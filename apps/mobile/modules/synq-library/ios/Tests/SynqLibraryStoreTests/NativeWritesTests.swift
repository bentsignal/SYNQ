import Foundation
import SQLite3
import XCTest

@testable import SynqLibraryStore

/// The repository root, from this file's place in it.
private let repoRoot: URL = {
  var url = URL(fileURLWithPath: #filePath)
  // SynqLibraryStoreTests/Tests/ios/synq-library/modules/mobile/apps
  for _ in 0..<8 { url.deleteLastPathComponent() }
  return url
}()

private let dbPackage = repoRoot.appendingPathComponent("packages/db")

/// A library.db made by the app's own migrations (`packages/db/drizzle`, in
/// the journal's order), as `migrateLibraryDb` makes it.
private func migratedLibrary() throws -> LibraryStore {
  let url = FileManager.default.temporaryDirectory
    .appendingPathComponent("synq-library-\(UUID().uuidString).db")
  var handle: OpaquePointer?
  XCTAssertEqual(sqlite3_open(url.path, &handle), SQLITE_OK)
  sqlite3_close(handle)
  let db = try XCTUnwrap(Database(url: url, readOnly: false))
  try db.run("PRAGMA journal_mode = WAL")

  let journalURL = dbPackage.appendingPathComponent("drizzle/meta/_journal.json")
  let journal = try JSONSerialization.jsonObject(with: Data(contentsOf: journalURL)) as? [String: Any]
  let entries = try XCTUnwrap(journal?["entries"] as? [[String: Any]])
  XCTAssertFalse(entries.isEmpty)
  for entry in entries {
    let tag = try XCTUnwrap(entry["tag"] as? String)
    let sql = try String(contentsOf: dbPackage.appendingPathComponent("drizzle/\(tag).sql"), encoding: .utf8)
    for statement in sql.components(separatedBy: "--> statement-breakpoint") {
      let trimmed = statement.trimmingCharacters(in: .whitespacesAndNewlines)
      if !trimmed.isEmpty { try db.run(trimmed) }
    }
  }
  return LibraryStore(databaseURL: url)
}

private struct Scenario {
  let name: String
  let seed: [String]
  let steps: [[String: Any]]
  let expected: [String: Any]
}

private func scenarios() throws -> [Scenario] {
  let url = dbPackage.appendingPathComponent("src/library/native-writes.json")
  let fixture = try JSONSerialization.jsonObject(with: Data(contentsOf: url)) as? [String: Any]
  let list = try XCTUnwrap(fixture?["scenarios"] as? [[String: Any]])
  return try list.map { item in
    Scenario(
      name: try XCTUnwrap(item["name"] as? String),
      seed: try XCTUnwrap(item["seed"] as? [String]),
      steps: try XCTUnwrap(item["steps"] as? [[String: Any]]),
      expected: try XCTUnwrap(item["expected"] as? [String: Any], "run UPDATE_NATIVE_WRITES=1 in packages/db")
    )
  }
}

/// The same shape as `outcome()` in native-writes.test.ts.
private func outcome(_ store: LibraryStore) throws -> [String: Any] {
  let db = try XCTUnwrap(Database(url: store.databaseURL, readOnly: true))
  let playlists = try db.rows(
    "SELECT id, name, kind, created_at, updated_at FROM playlists ORDER BY id"
  ) { row -> [String: Any] in
    ["id": row.int(0), "name": row.text(1) ?? "", "kind": row.text(2) ?? "", "createdAt": row.int(3), "updatedAt": row.int(4)]
  }
  let songs = try db.rows(
    "SELECT playlist_id, song_id, position FROM playlist_songs ORDER BY playlist_id, position"
  ) { row -> [String: Any] in
    ["playlistId": row.int(0), "songId": row.int(1), "position": row.double(2)]
  }
  return ["playlists": playlists, "playlistSongs": songs]
}

final class NativeWritesTests: XCTestCase {
  /// Every scenario in packages/db's native-writes.json ends as @synq/db
  /// leaves it.
  func testWritesMatchSynqDb() throws {
    let all = try scenarios()
    XCTAssertFalse(all.isEmpty)
    for scenario in all {
      let store = try migratedLibrary()
      let db = try XCTUnwrap(Database(url: store.databaseURL, readOnly: false))
      for statement in scenario.seed { try db.run(statement) }

      for step in scenario.steps {
        let songId = try XCTUnwrap(step["songId"] as? Int)
        let now = try XCTUnwrap(step["now"] as? Int)
        switch step["op"] as? String {
        case "like":
          store.setLiked(songId: songId, try XCTUnwrap(step["liked"] as? Bool), now: now)
        case "add":
          _ = store.addSong(songId, toPlaylistNamed: try XCTUnwrap(step["playlist"] as? String), now: now)
        default:
          XCTFail("\(scenario.name): unknown step \(step)")
        }
      }

      let actual = try outcome(store)
      XCTAssertEqual(
        NSDictionary(dictionary: actual), NSDictionary(dictionary: scenario.expected),
        "\(scenario.name): \(actual)"
      )
    }
  }

  func testAddReportsWhatHappened() throws {
    let store = try migratedLibrary()
    let db = try XCTUnwrap(Database(url: store.databaseURL, readOnly: false))
    try db.run("INSERT INTO songs (id, title, added_at) VALUES (1, 'Tidewater', 1)")
    try db.run("INSERT INTO playlists (id, name, kind, created_at, updated_at) VALUES (1, 'Liked Songs', 'liked', 1, 1)")

    let created = try XCTUnwrap(store.addSong(1, toPlaylistNamed: "my road trip playlist", now: 5))
    XCTAssertEqual(created.playlist.name, "Road Trip")
    XCTAssertTrue(created.created)
    XCTAssertTrue(created.added)

    let again = try XCTUnwrap(store.addSong(1, toPlaylistNamed: "Road Trip!", now: 6))
    XCTAssertEqual(again.playlist.id, created.playlist.id)
    XCTAssertFalse(again.created)
    XCTAssertFalse(again.added)

    let liked = try XCTUnwrap(store.addSong(1, toPlaylistNamed: "my favorites", now: 7))
    XCTAssertTrue(liked.playlist.liked)
    XCTAssertTrue(store.isLiked(songId: 1))

    XCTAssertNil(store.addSong(2, toPlaylistNamed: "Anything", now: 8))
    XCTAssertEqual(store.playlists().count, 2)
  }

  func testNoLibraryWritesNothing() {
    let store = LibraryStore(databaseURL: URL(fileURLWithPath: "/nonexistent/library.db"))
    XCTAssertFalse(store.setLiked(songId: 1, true))
    XCTAssertNil(store.addSong(1, toPlaylistNamed: "Road Trip"))
    XCTAssertFalse(FileManager.default.fileExists(atPath: "/nonexistent/library.db"))
  }
}

final class NamesTests: XCTestCase {
  func testCleanAndKeyMatchSynqDb() {
    // text.ts: cleanName and nameKey.
    XCTAssertEqual(Names.clean("  Road \t  Trip \n"), "Road Trip")
    XCTAssertEqual(Names.clean("Cafe\u{301}"), "Café")
    XCTAssertEqual(Names.key("Tyler,The  Creator"), "tyler, the creator")
    XCTAssertEqual(Names.key("Rock , Pop"), Names.key("rock,pop"))
  }

  func testPlaylistByName() {
    let playlists = [
      PlaylistName(id: 1, name: "Liked Songs", liked: true),
      PlaylistName(id: 2, name: "Road Trip", liked: false),
      PlaylistName(id: 3, name: "My Mix", liked: false),
      PlaylistName(id: 4, name: "Rock & Roll", liked: false),
    ]
    func find(_ name: String) -> Int? { LibraryStore.playlist(named: name, in: playlists)?.id }
    XCTAssertEqual(find("road trip"), 2)
    XCTAssertEqual(find("my road trip playlist"), 2)
    XCTAssertEqual(find("Road-Trip"), 2)
    XCTAssertEqual(find("my mix"), 3)
    XCTAssertEqual(find("rock and roll"), 4)
    XCTAssertEqual(find("liked songs"), 1)
    XCTAssertEqual(find("my favorites"), 1)
    // Only the same name: adding never lands in a playlist that merely starts alike.
    XCTAssertNil(find("road"))
    XCTAssertNil(find("Road Trip 2"))
  }

  func testNewPlaylistName() {
    XCTAssertEqual(Names.forNewPlaylist("road trip"), "Road Trip")
    XCTAssertEqual(Names.forNewPlaylist("my night drive playlist"), "Night Drive")
    XCTAssertEqual(Names.forNewPlaylist("90s R&B"), "90s R&B")
    XCTAssertEqual(Names.forNewPlaylist("playlist"), "Playlist")
  }
}
