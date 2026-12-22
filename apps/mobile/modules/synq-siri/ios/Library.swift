import Foundation
import SynqAudio
import SynqLibrary

/// The library as Siri needs it, read straight from `Documents/SQLite/library.db`
/// (schema: `packages/db/src/schema.ts`) through the store native code shares
/// (`LibraryStore`). Paths in it are relative to `Documents/`, which moves
/// across updates.
struct Library {
  struct Named {
    let id: Int
    let name: String
    /// An album's artists, for "play <album> by <artist>".
    var artists = ""
    /// Liked Songs, among playlists.
    var liked = false
  }

  struct Song {
    let id: Int
    let title: String
    let filePath: String?
    let durationMs: Int
    let artists: String
    let albumName: String?
    /// The cover it shows, if any.
    let artwork: Cover?
  }

  /// A cover: its one file (`Album Covers/x.jpg`), or 2.5.2's pair
  /// (`cover_full.jpg`, `cover_small.jpg`) in an id folder it hasn't left yet.
  struct Cover {
    let path: String?
    let folder: String

    /// The first of its files that's there, `Documents/`-relative paths.
    var url: URL? {
      let candidates = path.map { [$0] } ?? ["full", "small"].map { "\(folder)/cover_\($0).jpg" }
      return candidates
        .map { Library.documents.appendingPathComponent($0) }
        .first { FileManager.default.fileExists(atPath: $0.path) }
    }
  }

  static var documents: URL { documentsURL }

  private let db: Database

  init?() {
    guard let db = Database(url: LibraryStore.app.databaseURL, readOnly: true) else { return nil }
    self.db = db
  }

  /// Every playlist, Liked Songs included (`liked`).
  func playlists() -> [Named] {
    var result: [Named] = []
    each("SELECT id, name, kind FROM playlists") { row in
      if let id = row.int(0) {
        result.append(Named(id: id, name: row.text(1) ?? "", liked: row.text(2) == "liked"))
      }
    }
    return result
  }

  func albums() -> [Named] {
    var result: [Named] = []
    each(
      """
      SELECT al.id, al.name, (
        SELECT group_concat(name, ', ') FROM (
          SELECT ar.name FROM album_artists aa JOIN artists ar ON ar.id = aa.artist_id
          WHERE aa.album_id = al.id ORDER BY aa.position
        )
      ) FROM albums al
      """
    ) { row in
      if let id = row.int(0) {
        result.append(Named(id: id, name: row.text(1) ?? "", artists: row.text(2) ?? ""))
      }
    }
    return result
  }

  func artists() -> [Named] {
    var result: [Named] = []
    each("SELECT id, name FROM artists") { row in
      if let id = row.int(0) { result.append(Named(id: id, name: row.text(1) ?? "")) }
    }
    return result
  }

  /// Every song, by id.
  func songs() -> [Int: Song] {
    var result: [Int: Song] = [:]
    // Before the app's first launch after an update, covers have no paths yet.
    let named = db.hasColumn("songs", "artwork_path")
    let paths = named ? "s.artwork_path, al.artwork_path" : "NULL, NULL"
    each(
      """
      SELECT s.id, s.title, s.file_path, s.duration_ms, s.artwork_version, s.use_album_artwork,
        (SELECT group_concat(name, ', ') FROM (
          SELECT ar.name FROM song_artists sa JOIN artists ar ON ar.id = sa.artist_id
          WHERE sa.song_id = s.id ORDER BY sa.position
        )),
        al.id, al.name, al.artwork_version, \(paths)
      FROM songs s
      LEFT JOIN album_songs als ON als.song_id = s.id
      LEFT JOIN albums al ON al.id = als.album_id
      """
    ) { row in
      guard let id = row.int(0) else { return }
      // The song's cover, as `coverArtwork` picks it: the album's first unless
      // the song says otherwise, then its own.
      let own = row.int(4) != nil ? Cover(path: row.text(10), folder: "library/\(id)") : nil
      let album = row.int(7).flatMap { albumId in
        row.int(9) != nil ? Cover(path: row.text(11), folder: "albums/\(albumId)") : nil
      }
      let useAlbum = (row.int(5) ?? 1) != 0
      result[id] = Song(
        id: id,
        title: row.text(1) ?? "",
        filePath: row.text(2),
        durationMs: row.int(3) ?? 0,
        artists: row.text(6) ?? "",
        albumName: row.text(8),
        artwork: useAlbum ? album ?? own : own
      )
    }
    return result
  }

  /// All songs in title order, as the Songs tab lists them by default.
  func librarySongIds() -> [Int] {
    ids("SELECT id FROM songs ORDER BY title COLLATE NOCASE, id")
  }

  func playlistSongIds(_ playlistId: Int) -> [Int] {
    ids("SELECT song_id FROM playlist_songs WHERE playlist_id = ? ORDER BY position", [playlistId])
  }

  func albumSongIds(_ albumId: Int) -> [Int] {
    ids(
      """
      SELECT s.id FROM album_songs als JOIN songs s ON s.id = als.song_id
      WHERE als.album_id = ? ORDER BY als.track IS NULL, als.track, s.title COLLATE NOCASE
      """,
      [albumId]
    )
  }

  func artistSongIds(_ artistId: Int) -> [Int] {
    ids(
      """
      SELECT s.id FROM song_artists sa JOIN songs s ON s.id = sa.song_id
      LEFT JOIN album_songs als ON als.song_id = s.id
      LEFT JOIN albums al ON al.id = als.album_id
      WHERE sa.artist_id = ?
      ORDER BY al.name IS NULL, al.name COLLATE NOCASE, als.track IS NULL, als.track, s.title COLLATE NOCASE
      """,
      [artistId]
    )
  }

  private func ids(_ sql: String, _ bindings: [Any?] = []) -> [Int] {
    var result: [Int] = []
    each(sql, bindings) { row in
      if let id = row.int(0) { result.append(id) }
    }
    return result
  }

  /// Calls `read` for each row of `sql`; nothing when the query fails.
  private func each(_ sql: String, _ bindings: [Any?] = [], _ read: (OptionalRow) -> Void) {
    _ = try? db.rows(sql, bindings) { read(OptionalRow(row: $0)) }
  }

  /// The engine's track for a song; `key` is its queue entry's id.
  static func track(_ song: Song, key: String) -> Track {
    let documents = documents
    let file = song.filePath ?? "library/\(song.id)/missing"
    let artwork = song.artwork?.url
    return Track(
      id: key,
      url: documents.appendingPathComponent(file),
      title: song.title,
      artist: song.artists.isEmpty ? "Unknown Artist" : song.artists,
      album: song.albumName,
      artworkURL: artwork,
      durationMs: song.durationMs > 0 ? Double(song.durationMs) : nil
    )
  }
}

/// A row whose integers read as nil when NULL.
struct OptionalRow {
  let row: Row

  func int(_ column: Int32) -> Int? {
    row.isNull(column) ? nil : row.int(column)
  }

  func text(_ column: Int32) -> String? {
    row.text(column)
  }
}
