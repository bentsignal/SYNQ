import Foundation

/// A song as JavaScript gets it, from the library or the catalog:
/// `id` is the Apple Music id SYNQ stores (`songs.apple_music_id`): the
/// catalog id, or `library:` and the library id for a song that isn't in the
/// catalog (an upload).
struct SongInfo {
  var id: String
  var title: String
  var artist: String
  var album: String?
  var albumArtist: String?
  var compilation = false
  var albumId: String?
  var trackNumber: Int?
  var discNumber: Int?
  var durationMs: Double
  var year: Int?
  var addedAt: Double?
  var artworkUrl: String?

  var dictionary: [String: Any?] {
    [
      "id": id,
      "title": title,
      "artist": artist,
      "album": album,
      "albumArtist": albumArtist,
      "compilation": compilation,
      "albumId": albumId,
      "trackNumber": trackNumber,
      "discNumber": discNumber,
      "durationMs": durationMs,
      "year": year,
      "addedAt": addedAt,
      "artworkUrl": artworkUrl,
    ]
  }
}

struct AlbumInfo {
  var id: String
  var title: String
  var artist: String
  var year: Int?
  var trackCount: Int
  var artworkUrl: String?

  var dictionary: [String: Any?] {
    ["id": id, "title": title, "artist": artist, "year": year, "trackCount": trackCount, "artworkUrl": artworkUrl]
  }
}

struct ArtistInfo {
  var id: String
  var name: String
  var artworkUrl: String?

  var dictionary: [String: Any?] {
    ["id": id, "name": name, "artworkUrl": artworkUrl]
  }
}

struct PlaylistInfo {
  var id: String
  var name: String
  var songIds: [String]

  var dictionary: [String: Any?] {
    ["id": id, "name": name, "songIds": songIds]
  }
}

struct SearchResults {
  var songs: [SongInfo]
  var albums: [AlbumInfo]
  var artists: [ArtistInfo]

  var dictionary: [String: Any?] {
    [
      "songs": songs.map(\.dictionary),
      "albums": albums.map(\.dictionary),
      "artists": artists.map(\.dictionary),
    ]
  }
}

struct SubscriptionInfo {
  var canPlayCatalogContent: Bool
  var canBecomeSubscriber: Bool
  var hasCloudLibraryEnabled: Bool

  var dictionary: [String: Any?] {
    [
      "canPlayCatalogContent": canPlayCatalogContent,
      "canBecomeSubscriber": canBecomeSubscriber,
      "hasCloudLibraryEnabled": hasCloudLibraryEnabled,
    ]
  }
}

/// Apple Music for the module: MusicKit on a device, made-up data in the
/// simulator (which can't reach Apple Music).
protocol AppleMusicSource {
  func authorizationStatus() -> String
  func requestAuthorization() async -> String
  func subscription() async -> SubscriptionInfo
  /// Every song in the Apple Music library.
  func librarySongs() async throws -> [SongInfo]
  func libraryPlaylists() async throws -> [PlaylistInfo]
  func search(_ term: String, limit: Int) async throws -> SearchResults
  /// A catalog album and its songs, in order.
  func album(_ id: String) async throws -> (AlbumInfo, [SongInfo])?
  /// A catalog artist, their top songs, and their albums.
  func artist(_ id: String) async throws -> (ArtistInfo, [SongInfo], [AlbumInfo])?
  /// Adds catalog songs to the Apple Music library.
  func addToLibrary(_ ids: [String]) async throws
}

enum AppleMusicIds {
  static let libraryPrefix = "library:"

  static func isLibrary(_ id: String) -> Bool { id.hasPrefix(libraryPrefix) }

  static func libraryId(_ id: String) -> String { String(id.dropFirst(libraryPrefix.count)) }
}

enum AppleMusicError: LocalizedError {
  case notAuthorized
  case unavailable

  var errorDescription: String? {
    switch self {
    case .notAuthorized: return "SYNQ isn't allowed to use Apple Music. Turn on Media & Apple Music for SYNQ in Settings."
    case .unavailable: return "This isn't available in Apple Music."
    }
  }
}

extension Date {
  var milliseconds: Double { timeIntervalSince1970 * 1000 }

  var year: Int { Calendar(identifier: .gregorian).component(.year, from: self) }
}
