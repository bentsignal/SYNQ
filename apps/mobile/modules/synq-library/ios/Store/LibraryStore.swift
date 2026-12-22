import Foundation

/// `Documents/`, which stored paths are relative to.
public let documentsURL = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]

/// A playlist by name, for finding one by what someone said.
public struct PlaylistName: Equatable, Sendable {
  public let id: Int
  public let name: String
  /// Liked Songs (`kind = 'liked'`).
  public let liked: Bool

  public init(id: Int, name: String, liked: Bool) {
    self.id = id
    self.name = name
    self.liked = liked
  }
}

/// A song added to a playlist from outside the app (Siri, Shortcuts).
public struct PlaylistAddition: Equatable, Sendable {
  public let playlist: PlaylistName
  /// The playlist was made for this song.
  public let created: Bool
  /// False when the playlist already held the song.
  public let added: Bool
}

/// The library database (`Documents/SQLite/library.db`, written by JavaScript
/// through expo-sqlite and Drizzle; schema in `packages/db/src/schema.ts`) for
/// native code that runs without JavaScript: CarPlay, Siri, and Shortcuts.
///
/// Every write here is made the way `@synq/db` makes it (the function named
/// on each), and `packages/db/src/library/native-writes.json` holds the
/// outcomes both must reach (`swift test` here, `native-writes.test.ts`
/// there). Each call opens the file and closes it again: a backup restore
/// replaces the file, and a connection held open would keep reading the old
/// one. After a write, call `LibraryChanges.post()` so the app refreshes.
public struct LibraryStore: Sendable {
  public static let app = LibraryStore(databaseURL: documentsURL.appendingPathComponent("SQLite/library.db"))

  public let databaseURL: URL

  public init(databaseURL: URL) {
    self.databaseURL = databaseURL
  }

  public static func now() -> Int {
    Int(Date().timeIntervalSince1970 * 1000)
  }

  // MARK: - Connections

  /// Runs reads on a read-only connection; nil when the library can't be read.
  public func read<T>(_ body: (Database) throws -> T) -> T? {
    guard let db = Database(url: databaseURL, readOnly: true) else { return nil }
    return try? body(db)
  }

  /// Runs `body` in one transaction; nil when nothing was written (no
  /// library yet, or it threw and rolled back).
  @discardableResult
  public func write<T>(_ body: (Database) throws -> T) -> T? {
    guard let db = Database(url: databaseURL, readOnly: false) else { return nil }
    return try? db.transaction { try body(db) }
  }

  // MARK: - Songs

  public func songExists(_ songId: Int) -> Bool {
    read { db in try Self.songExists(db, songId) } ?? false
  }

  /// A song's title; nil when it isn't in the library.
  public func songTitle(_ songId: Int) -> String? {
    read { db in try db.rows("SELECT title FROM songs WHERE id = ?1", [songId]) { $0.text(0) ?? "" }.first } ?? nil
  }

  private static func songExists(_ db: Database, _ songId: Int) throws -> Bool {
    try !db.rows("SELECT 1 FROM songs WHERE id = ?1", [songId]) { _ in true }.isEmpty
  }

  // MARK: - Liked Songs

  public func likedPlaylistId() -> Int? {
    read { db in try Self.likedPlaylistId(db) } ?? nil
  }

  public func isLiked(songId: Int) -> Bool {
    read { db in
      try !db.rows(
        """
        SELECT 1 FROM playlist_songs ps JOIN playlists p ON p.id = ps.playlist_id
        WHERE p.kind = 'liked' AND ps.song_id = ?1 LIMIT 1
        """,
        [songId]
      ) { _ in true }.isEmpty
    } ?? false
  }

  /// Likes a song (to the end of Liked Songs) or unlikes it, as
  /// `setSongLiked` does, Liked Songs made first if it's missing
  /// (`ensureLikedPlaylist`). Returns false when nothing could be written,
  /// and for a song that isn't in the library: then it writes nothing at all,
  /// where `setSongLiked` would still make Liked Songs, so a library the
  /// 2.5.2 import hasn't filled yet stays untouched.
  @discardableResult
  public func setLiked(songId: Int, _ liked: Bool, now: Int = LibraryStore.now()) -> Bool {
    write { db -> Bool in
      guard try Self.songExists(db, songId) else { return false }
      let playlistId = try Self.ensureLikedPlaylist(db, now: now)
      if liked {
        try Self.addSongs(db, [songId], to: playlistId, now: now)
      } else {
        try Self.removeSongs(db, [songId], from: playlistId, now: now)
      }
      return true
    } ?? false
  }

  private static func likedPlaylistId(_ db: Database) throws -> Int? {
    try db.rows("SELECT id FROM playlists WHERE kind = 'liked' LIMIT 1") { $0.int(0) }.first
  }

  /// `ensureLikedPlaylist`.
  private static func ensureLikedPlaylist(_ db: Database, now: Int) throws -> Int {
    if let id = try likedPlaylistId(db) { return id }
    try db.run(
      "INSERT INTO playlists (name, kind, created_at, updated_at) VALUES (?1, 'liked', ?2, ?2)",
      ["Liked Songs", now]
    )
    return db.lastInsertedId
  }

  // MARK: - Playlists

  /// Every playlist, Liked Songs included.
  public func playlists() -> [PlaylistName] {
    read { db in try Self.playlists(db) } ?? []
  }

  private static func playlists(_ db: Database) throws -> [PlaylistName] {
    try db.rows("SELECT id, name, kind FROM playlists ORDER BY id") { row in
      PlaylistName(id: row.int(0), name: row.text(1) ?? "", liked: row.text(2) == "liked")
    }
  }

  /// The playlist a spoken name means, if there is one: the same name as the
  /// app compares names, else the same name ignoring punctuation and accents;
  /// then the same again without "my" and "playlist" around it. Liked Songs
  /// answers to what people call it ("my favorites").
  public static func playlist(named spoken: String, in playlists: [PlaylistName]) -> PlaylistName? {
    let variants = [spoken, Names.withoutPlaylistWords(spoken)]
    for variant in variants {
      let key = Names.key(variant)
      if let found = playlists.first(where: { Names.key($0.name) == key }) { return found }
    }
    for variant in variants {
      let key = Names.spoken(variant)
      guard !key.isEmpty else { continue }
      if let found = playlists.first(where: { Names.spoken($0.name) == key }) { return found }
      if Names.likedSongs.contains(key), let liked = playlists.first(where: \.liked) { return liked }
    }
    return nil
  }

  /// Adds a song to the end of a playlist (`addSongsToPlaylist`).
  public func addSong(_ songId: Int, toPlaylist playlistId: Int, now: Int = LibraryStore.now()) -> PlaylistAddition? {
    write { db -> PlaylistAddition? in
      guard try Self.songExists(db, songId),
        let playlist = try Self.playlists(db).first(where: { $0.id == playlistId })
      else { return nil }
      let added = try Self.addSongs(db, [songId], to: playlistId, now: now)
      return PlaylistAddition(playlist: playlist, created: false, added: added > 0)
    } ?? nil
  }

  /// Adds a song to the playlist a spoken name means (`playlist(named:in:)`),
  /// making the playlist first when there's none (`createPlaylist`). Nothing
  /// is written for a song that isn't in the library.
  public func addSong(_ songId: Int, toPlaylistNamed spoken: String, now: Int = LibraryStore.now()) -> PlaylistAddition? {
    write { db -> PlaylistAddition? in
      guard try Self.songExists(db, songId) else { return nil }
      let all = try Self.playlists(db)
      var created = false
      let playlist: PlaylistName
      if let found = Self.playlist(named: spoken, in: all) {
        playlist = found
      } else {
        let name = Names.forNewPlaylist(spoken)
        playlist = PlaylistName(id: try Self.createPlaylist(db, name: name, existing: all, now: now), name: name, liked: false)
        created = true
      }
      let added = try Self.addSongs(db, [songId], to: playlist.id, now: now)
      return PlaylistAddition(playlist: playlist, created: created, added: added > 0)
    } ?? nil
  }

  /// `createPlaylist`: a user playlist with a cleaned, non-empty name no
  /// other playlist has (ignoring case).
  private static func createPlaylist(_ db: Database, name: String, existing: [PlaylistName], now: Int) throws -> Int {
    let cleaned = Names.clean(name)
    guard !cleaned.isEmpty else { throw SQLiteError(message: "Playlist name is required") }
    let key = Names.key(cleaned)
    guard !existing.contains(where: { Names.key($0.name) == key }) else {
      throw SQLiteError(message: "A playlist named \"\(cleaned)\" already exists")
    }
    try db.run(
      "INSERT INTO playlists (name, kind, created_at, updated_at) VALUES (?1, 'user', ?2, ?2)",
      [cleaned, now]
    )
    return db.lastInsertedId
  }

  /// `addSongsToPlaylist`: appends the songs not already there, in order,
  /// after the last position (rounded down), and touches the playlist when
  /// any were added. Returns how many were.
  @discardableResult
  private static func addSongs(_ db: Database, _ songIds: [Int], to playlistId: Int, now: Int) throws -> Int {
    let present = Set(try db.rows("SELECT song_id FROM playlist_songs WHERE playlist_id = ?1", [playlistId]) { $0.int(0) })
    var seen = Set<Int>()
    var added: [Int] = []
    for id in songIds where seen.insert(id).inserted {
      if !present.contains(id), try songExists(db, id) { added.append(id) }
    }
    guard !added.isEmpty else { return 0 }
    let last = try db.rows("SELECT MAX(position) FROM playlist_songs WHERE playlist_id = ?1", [playlistId]) { row in
      row.isNull(0) ? nil : row.double(0)
    }.first ?? nil
    let start = (last ?? 0).rounded(.down) + 1
    for (offset, id) in added.enumerated() {
      try db.run(
        "INSERT INTO playlist_songs (playlist_id, song_id, position) VALUES (?1, ?2, ?3)",
        [playlistId, id, start + Double(offset)]
      )
    }
    try touch(db, playlistId, now: now)
    return added.count
  }

  /// `removeSongsFromPlaylist`.
  private static func removeSongs(_ db: Database, _ songIds: [Int], from playlistId: Int, now: Int) throws {
    var removed = 0
    for id in Set(songIds) {
      try db.run("DELETE FROM playlist_songs WHERE playlist_id = ?1 AND song_id = ?2", [playlistId, id])
      removed += db.changes
    }
    if removed > 0 { try touch(db, playlistId, now: now) }
  }

  /// `touchPlaylist`.
  private static func touch(_ db: Database, _ playlistId: Int, now: Int) throws {
    try db.run("UPDATE playlists SET updated_at = ?1 WHERE id = ?2", [now, playlistId])
  }
}
