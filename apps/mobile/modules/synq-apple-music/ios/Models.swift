import UIKit

/// A song in the Apple Music library, as JavaScript gets it. Ids are the
/// library's persistent ids as strings: a `UInt64` doesn't fit a JS number.
struct SongInfo {
  let id: String
  let title: String
  let artist: String
  let album: String
  let albumId: String?
  let artistId: String?
  let durationMs: Double
  let trackNumber: Int
  let discNumber: Int
  /// In iCloud Music Library and not downloaded: it streams.
  let isCloud: Bool
  /// The song whose cover stands for this one (itself), or nil with no cover.
  let artworkId: String?

  var dictionary: [String: Any] {
    [
      "id": id,
      "title": title,
      "artist": artist,
      "album": album,
      "albumId": albumId as Any,
      "artistId": artistId as Any,
      "durationMs": durationMs,
      "trackNumber": trackNumber,
      "discNumber": discNumber,
      "isCloud": isCloud,
      "artworkId": artworkId as Any,
    ]
  }
}

struct AlbumInfo {
  let id: String
  let title: String
  let artist: String
  let artistId: String?
  let year: Int?
  let songCount: Int
  let artworkId: String?

  var dictionary: [String: Any] {
    [
      "id": id,
      "title": title,
      "artist": artist,
      "artistId": artistId as Any,
      "year": year as Any,
      "songCount": songCount,
      "artworkId": artworkId as Any,
    ]
  }
}

struct ArtistInfo {
  let id: String
  let name: String
  let songCount: Int
  let artworkId: String?

  var dictionary: [String: Any] {
    ["id": id, "name": name, "songCount": songCount, "artworkId": artworkId as Any]
  }
}

struct PlaylistInfo {
  let id: String
  let name: String
  let songCount: Int
  let artworkId: String?

  var dictionary: [String: Any] {
    ["id": id, "name": name, "songCount": songCount, "artworkId": artworkId as Any]
  }
}

/// What JavaScript reads from the library. Calls may come from any queue.
protocol MusicLibrary: AnyObject {
  /// "notDetermined", "denied", "restricted", or "authorized".
  func authorizationStatus() -> String
  func requestAuthorization(_ done: @escaping (String) -> Void)
  func songs() -> [SongInfo]
  func albums() -> [AlbumInfo]
  func artists() -> [ArtistInfo]
  func playlists() -> [PlaylistInfo]
  func albumSongs(_ id: String) -> [SongInfo]
  func artistSongs(_ id: String) -> [SongInfo]
  func artistAlbums(_ id: String) -> [AlbumInfo]
  func playlistSongs(_ id: String) -> [SongInfo]
  func artwork(_ songId: String, pixels: CGFloat) -> UIImage?
}

/// Where the queue player is, for JavaScript.
struct QueueSnapshot {
  /// "idle", "loading", "playing", "paused", "ended", or "error".
  let status: String
  let songId: String?
  let positionMs: Double
  let durationMs: Double

  var dictionary: [String: Any] {
    ["status": status, "songId": songId as Any, "positionMs": positionMs, "durationMs": durationMs]
  }
}

/// Plays library songs in an app-owned queue. Main thread only.
protocol MusicQueuePlayer: AnyObject {
  var onChange: (() -> Void)? { get set }
  var onError: ((String) -> Void)? { get set }
  var snapshot: QueueSnapshot { get }
  var isPlaying: Bool { get }
  /// Replaces the queue with `ids` and plays from `start`.
  func play(ids: [String], start: Int)
  /// Replaces the queue around the song playing, which carries on: `ids` is
  /// the whole new order, with the current song at `index`.
  func reorder(ids: [String], index: Int)
  /// Inserts songs after the entry at `index` of the queue.
  func insert(ids: [String], after index: Int, queue: [String])
  func resume()
  func pause()
  func next()
  func previous()
  func skip(to id: String)
  func seek(toMs: Double)
  /// "off", "all", or "one".
  func setRepeat(_ mode: String)
}
