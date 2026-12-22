import Foundation
import SynqLibrary

// CarPlay's lists, read from the library (`Documents/SQLite/library.db`)
// through the store native code shares (`LibraryStore` in
// modules/synq-library), so CarPlay works before React Native starts. Likes
// are the store's (`LibraryStore.setLiked`); the one write here is
// `last_played_at` for Recents.

/// Where a list of songs comes from. `kind` and `id` match JavaScript's
/// `PlaybackSource`, so the session and Recents read the same.
struct SongSource: Equatable {
  enum Kind: String {
    case library
    case liked
    case playlist
    case album
    case artist
  }

  var kind: Kind
  var id: Int?

  /// All songs and Liked Songs are one of a kind, so they carry no id.
  var isWhole: Bool { kind == .library || kind == .liked }

  /// As stored in the session (`{ kind, id }`).
  var json: [String: Any] {
    var value: [String: Any] = ["kind": kind.rawValue]
    if let id, !isWhole { value["id"] = id }
    return value
  }

  init(kind: Kind, id: Int?) {
    self.kind = kind
    self.id = id
  }

  init?(json: Any?) {
    guard let json = json as? [String: Any],
      let kind = (json["kind"] as? String).flatMap(Kind.init(rawValue:))
    else { return nil }
    self.init(kind: kind, id: json["id"] as? Int)
    if !isWhole && id == nil { return nil }
  }
}

/// A cover: its one file (`Album Covers/x.jpg`), with its small size inside
/// it as a preview, or 2.5.2's pair (`cover_full.jpg`, `cover_small.jpg`) in
/// an id folder it hasn't left yet.
struct CoverFile {
  var path: String?
  var folder: String

  func url(small: Bool) -> URL? {
    let candidates =
      path.map { [$0] }
      ?? (small ? ["small", "full"] : ["full", "small"]).map { "\(folder)/cover_\($0).jpg" }
    return candidates
      .map { documentsURL.appendingPathComponent($0) }
      .first { FileManager.default.fileExists(atPath: $0.path) }
  }

  /// A row's cover: none without a version.
  static func from(_ row: Row, version: Int32, path: Int32, folder: String) -> CoverFile? {
    row.isNull(version) ? nil : CoverFile(path: row.text(path), folder: folder)
  }
}

struct LibrarySong {
  var id: Int
  var title: String
  var artist: String
  var album: String?
  var durationMs: Double
  var fileURL: URL
  /// The artwork it shows, if any.
  var artwork: CoverFile?

  func artworkURL(small: Bool) -> URL? {
    artwork?.url(small: small)
  }
}

struct LibraryCollection {
  var source: SongSource
  var name: String
  var detail: String?
  var artwork: CoverFile?
  var songCount: Int

  var artworkURL: URL? {
    artwork?.url(small: true)
  }
}

enum LibraryReader {
  // MARK: - Browsing

  /// Liked Songs, then the user's playlists newest first, as the Playlists
  /// screen shows them by default.
  static func playlists() -> [LibraryCollection] {
    read { db in
      try db.rows(
        """
        SELECT p.id, p.name, p.artwork_version,
          (SELECT COUNT(*) FROM playlist_songs ps WHERE ps.playlist_id = p.id),
          p.kind = 'liked', \(db.artworkPath("p"))
        FROM playlists p
        WHERE p.kind IN ('liked', 'user')
        ORDER BY p.kind = 'liked' DESC, p.created_at DESC, p.id DESC
        """
      ) { row in
        let id = row.int(0)
        let count = row.int(3)
        return LibraryCollection(
          source: row.int(4) != 0 ? SongSource(kind: .liked, id: nil) : SongSource(kind: .playlist, id: id),
          name: row.text(1) ?? "",
          detail: songCount(count),
          artwork: CoverFile.from(row, version: 2, path: 5, folder: "playlists/\(id)"),
          songCount: count
        )
      }
    } ?? []
  }

  /// Artists with songs, by name.
  static func artists() -> [LibraryCollection] {
    read { db in
      try db.rows(
        """
        SELECT a.id, a.name, a.artwork_version, COUNT(sa.song_id) AS songs, \(db.artworkPath("a"))
        FROM artists a JOIN song_artists sa ON sa.artist_id = a.id
        GROUP BY a.id
        ORDER BY a.name COLLATE NOCASE, a.id
        """
      ) { row in
        let id = row.int(0)
        let count = row.int(3)
        return LibraryCollection(
          source: SongSource(kind: .artist, id: id),
          name: row.text(1) ?? "",
          detail: songCount(count),
          artwork: CoverFile.from(row, version: 2, path: 4, folder: "artists/\(id)"),
          songCount: count
        )
      }
    } ?? []
  }

  /// Albums with songs, by name, with their artists.
  static func albums() -> [LibraryCollection] {
    read { db in
      try db.rows(
        """
        SELECT al.id, al.name, al.artwork_version,
          (SELECT group_concat(name, ', ') FROM (
            SELECT a.name FROM album_artists aa JOIN artists a ON a.id = aa.artist_id
            WHERE aa.album_id = al.id ORDER BY aa.position)),
          COUNT(als.song_id), \(db.artworkPath("al"))
        FROM albums al JOIN album_songs als ON als.album_id = al.id
        GROUP BY al.id
        ORDER BY al.name COLLATE NOCASE, al.id
        """
      ) { row in
        let id = row.int(0)
        return LibraryCollection(
          source: SongSource(kind: .album, id: id),
          name: row.text(1) ?? "",
          detail: row.text(3),
          artwork: CoverFile.from(row, version: 2, path: 5, folder: "albums/\(id)"),
          songCount: row.int(4)
        )
      }
    } ?? []
  }

  /// A source's songs in the order the app shows them by default.
  static func songs(in source: SongSource) -> [LibrarySong] {
    read { db in
      switch source.kind {
      case .library:
        // The Songs screen's default sort, Date Added.
        return try db.rows(songQuery(db, join: "", order: "s.added_at DESC, s.id DESC"), map: song)
      case .liked:
        return try db.rows(
          songQuery(
            db,
            join: "JOIN playlist_songs ps ON ps.song_id = s.id JOIN playlists p ON p.id = ps.playlist_id AND p.kind = 'liked'",
            order: "ps.position"
          ),
          map: song
        )
      case .playlist:
        return try db.rows(
          songQuery(db, join: "JOIN playlist_songs ps ON ps.song_id = s.id AND ps.playlist_id = ?1", order: "ps.position"),
          [source.id ?? 0],
          map: song
        )
      case .album:
        return try db.rows(
          songQuery(
            db,
            join: "JOIN album_songs src ON src.song_id = s.id AND src.album_id = ?1",
            order: "src.track IS NULL, src.track, s.added_at, s.id"
          ),
          [source.id ?? 0],
          map: song
        )
      case .artist:
        return try db.rows(
          songQuery(
            db,
            join: "JOIN song_artists src ON src.song_id = s.id AND src.artist_id = ?1",
            order: "s.added_at DESC, s.id DESC"
          ),
          [source.id ?? 0],
          map: song
        )
      }
    } ?? []
  }

  /// Songs by id, in the order given (duplicates kept); missing ones are left out.
  static func songs(ids: [Int]) -> [LibrarySong] {
    guard !ids.isEmpty,
      let json = try? JSONSerialization.data(withJSONObject: ids),
      let list = String(data: json, encoding: .utf8)
    else { return [] }
    return read { db in
      try db.rows(
        songQuery(db, join: "JOIN json_each(?1) j ON j.value = s.id", order: "j.key"),
        [list],
        map: song
      )
    } ?? []
  }

  // MARK: - Recents

  /// When a list was last played from, for Home's Recents (`playedItem`,
  /// `recordPlayed`). From all songs it's the song chosen, and Shuffle
  /// chooses none.
  static func recordPlayed(_ source: SongSource, songId: Int?) {
    if source.kind == .library && songId == nil { return }
    let now = Int(Date().timeIntervalSince1970 * 1000)
    write { db in
      switch source.kind {
      case .library:
        try db.run("UPDATE songs SET last_played_at = ?1 WHERE id = ?2", [now, songId ?? 0])
      case .liked:
        try db.run("UPDATE playlists SET last_played_at = ?1 WHERE kind = 'liked'", [now])
      case .playlist:
        try db.run("UPDATE playlists SET last_played_at = ?1 WHERE id = ?2", [now, source.id ?? 0])
      case .album:
        try db.run("UPDATE albums SET last_played_at = ?1 WHERE id = ?2", [now, source.id ?? 0])
      case .artist:
        try db.run("UPDATE artists SET last_played_at = ?1 WHERE id = ?2", [now, source.id ?? 0])
      }
    }
  }

  // MARK: - Rows

  /// Every song query: the artists in credit order and the song's album,
  /// with the cover it shows chosen as `resolveSongArtwork` does.
  private static func songQuery(_ db: Database, join: String, order: String) -> String {
    """
    SELECT s.id, s.title, s.file_path, s.duration_ms, s.artwork_version, s.use_album_artwork,
      (SELECT group_concat(name, ', ') FROM (
        SELECT a.name FROM song_artists sa JOIN artists a ON a.id = sa.artist_id
        WHERE sa.song_id = s.id ORDER BY sa.position)),
      al.id, al.name, al.artwork_version, \(db.artworkPath("s")), \(db.artworkPath("al"))
    FROM songs s
    \(join)
    LEFT JOIN album_songs als ON als.song_id = s.id
    LEFT JOIN albums al ON al.id = als.album_id
    ORDER BY \(order)
    """
  }

  private static func song(_ row: Row) -> LibrarySong {
    let id = row.int(0)
    let ownArtwork = CoverFile.from(row, version: 4, path: 10, folder: "library/\(id)")
    let albumArtwork =
      row.isNull(7) ? nil : CoverFile.from(row, version: 9, path: 11, folder: "albums/\(row.int(7))")
    let usesAlbum = row.int(5) != 0
    let path = row.text(2) ?? "library/\(id)/missing"
    let artists = row.text(6) ?? ""
    let durationMs = Double(row.int(3))
    return LibrarySong(
      id: id,
      title: row.text(1) ?? "",
      artist: artists.isEmpty ? "Unknown Artist" : artists,
      album: row.text(8),
      durationMs: durationMs,
      fileURL: documentsURL.appendingPathComponent(path),
      artwork: usesAlbum ? albumArtwork ?? ownArtwork : ownArtwork
    )
  }

  private static func songCount(_ count: Int) -> String {
    count == 1 ? "1 song" : "\(count) songs"
  }

  // MARK: - Connections

  private static func read<T>(_ body: (Database) throws -> T) -> T? {
    LibraryStore.app.read(body)
  }

  private static func write(_ body: (Database) throws -> Void) {
    LibraryStore.app.write(body)
  }
}

extension Database {
  /// A row's cover path column (`p.artwork_path`), or NULL in a database the
  /// app hasn't migrated yet: CarPlay can start before the app first opens
  /// after an update.
  func artworkPath(_ alias: String) -> String {
    hasColumn("songs", "artwork_path") ? "\(alias).artwork_path" : "NULL"
  }
}
