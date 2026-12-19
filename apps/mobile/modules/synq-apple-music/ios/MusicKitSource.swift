import Foundation
import MusicKit

/// Apple Music through MusicKit. Catalog requests use the developer token
/// MusicKit makes for the app (the MusicKit service on its App ID).
struct MusicKitSource: AppleMusicSource {
  /// Covers are fetched at this size (pixels); SYNQ makes its own sizes.
  static let artworkPixels = 1200

  func authorizationStatus() -> String {
    Self.name(MusicAuthorization.currentStatus)
  }

  func requestAuthorization() async -> String {
    Self.name(await MusicAuthorization.request())
  }

  func subscription() async -> SubscriptionInfo {
    guard let subscription = try? await MusicSubscription.current else {
      return SubscriptionInfo(canPlayCatalogContent: false, canBecomeSubscriber: false, hasCloudLibraryEnabled: false)
    }
    return SubscriptionInfo(
      canPlayCatalogContent: subscription.canPlayCatalogContent,
      canBecomeSubscriber: subscription.canBecomeSubscriber,
      hasCloudLibraryEnabled: subscription.hasCloudLibraryEnabled
    )
  }

  // MARK: - Library

  func librarySongs() async throws -> [SongInfo] {
    try requireAuthorization()
    let albums = try await Self.all(MusicLibraryRequest<Album>())
    let songs = try await Self.all(MusicLibraryRequest<Song>())
    var albumsByTitle = [String: [Album]]()
    for album in albums { albumsByTitle[album.title.lowercased(), default: []].append(album) }

    var infos = songs.map { song -> SongInfo in
      let album = Self.album(of: song, in: albumsByTitle)
      var info = Self.info(song, id: Self.storedId(song))
      info.albumArtist = album?.artistName
      info.compilation = album?.isCompilation ?? false
      info.artworkUrl = Self.webURL(album?.artwork ?? song.artwork)
      return info
    }
    try await fillCatalogArtwork(&infos)
    return infos
  }

  func libraryPlaylists() async throws -> [PlaylistInfo] {
    try requireAuthorization()
    let playlists = try await Self.all(MusicLibraryRequest<Playlist>())
    var infos = [PlaylistInfo]()
    for playlist in playlists {
      let detailed = try await playlist.with([.tracks])
      let songIds = (detailed.tracks ?? []).compactMap { track -> String? in
        guard case .song(let song) = track else { return nil }
        return Self.storedId(song)
      }
      infos.append(PlaylistInfo(id: playlist.id.rawValue, name: playlist.name, songIds: songIds))
    }
    return infos
  }

  // MARK: - Catalog

  func search(_ term: String, limit: Int) async throws -> SearchResults {
    var request = MusicCatalogSearchRequest(term: term, types: [Song.self, Album.self, Artist.self])
    request.limit = limit
    let response = try await request.response()
    return SearchResults(
      songs: response.songs.map { Self.info($0, id: $0.id.rawValue) },
      albums: response.albums.map(Self.info),
      artists: response.artists.map(Self.info)
    )
  }

  func album(_ id: String) async throws -> (AlbumInfo, [SongInfo])? {
    let request = MusicCatalogResourceRequest<Album>(matching: \.id, equalTo: MusicItemID(id))
    guard let album = try await request.response().items.first else { return nil }
    let detailed = try await album.with([.tracks])
    let songs = (detailed.tracks ?? []).compactMap { track -> SongInfo? in
      guard case .song(let song) = track else { return nil }
      var info = Self.info(song, id: song.id.rawValue)
      info.albumArtist = album.artistName
      info.compilation = album.isCompilation ?? false
      info.albumId = album.id.rawValue
      return info
    }
    return (Self.info(album), songs)
  }

  func artist(_ id: String) async throws -> (ArtistInfo, [SongInfo], [AlbumInfo])? {
    let request = MusicCatalogResourceRequest<Artist>(matching: \.id, equalTo: MusicItemID(id))
    guard let artist = try await request.response().items.first else { return nil }
    let detailed = try await artist.with([.topSongs, .albums])
    return (
      Self.info(artist),
      (detailed.topSongs ?? []).map { Self.info($0, id: $0.id.rawValue) },
      (detailed.albums ?? []).map(Self.info)
    )
  }

  func addToLibrary(_ ids: [String]) async throws {
    try requireAuthorization()
    let catalogIds = ids.filter { !AppleMusicIds.isLibrary($0) }.map { MusicItemID($0) }
    guard !catalogIds.isEmpty else { return }
    let request = MusicCatalogResourceRequest<Song>(matching: \.id, memberOf: catalogIds)
    for song in try await request.response().items {
      try await MusicLibrary.shared.add(song)
    }
  }

  // MARK: - Helpers

  private func requireAuthorization() throws {
    guard MusicAuthorization.currentStatus == .authorized else { throw AppleMusicError.notAuthorized }
  }

  static func name(_ status: MusicAuthorization.Status) -> String {
    switch status {
    case .authorized: return "authorized"
    case .denied: return "denied"
    case .restricted: return "restricted"
    case .notDetermined: return "notDetermined"
    @unknown default: return "notDetermined"
    }
  }

  /// Every item a library request finds, batch by batch.
  static func all<Item>(_ request: MusicLibraryRequest<Item>) async throws -> [Item] {
    let response = try await request.response()
    var items = Array(response.items)
    var batch = response.items
    while batch.hasNextBatch, let next = try await batch.nextBatch(limit: 500) {
      items.append(contentsOf: next)
      batch = next
    }
    return items
  }

  /// The catalog id of a library song, from its play parameters; else its
  /// library id, marked.
  static func storedId(_ song: Song) -> String {
    if let catalogId = catalogId(of: song) { return catalogId }
    return AppleMusicIds.libraryPrefix + song.id.rawValue
  }

  static func catalogId(of song: Song) -> String? {
    guard
      let parameters = song.playParameters,
      let data = try? JSONEncoder().encode(parameters),
      let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any]
    else { return nil }
    if let id = json["catalogId"] as? String, !id.isEmpty { return id }
    if (json["isLibrary"] as? Bool) == false, let id = json["id"] as? String, !id.isEmpty { return id }
    return nil
  }

  /// The library album a song is on: the one with its title, preferring the
  /// one by its artist.
  static func album(of song: Song, in albumsByTitle: [String: [Album]]) -> Album? {
    guard let title = song.albumTitle?.lowercased(), let albums = albumsByTitle[title] else { return nil }
    return albums.first { $0.artistName.caseInsensitiveCompare(song.artistName) == .orderedSame }
      ?? albums.first { $0.isCompilation == true }
      ?? albums.first
  }

  /// An artwork URL JavaScript can download: library artwork can be a
  /// `musicKit://` URL only MusicKit's own views load.
  static func webURL(_ artwork: Artwork?) -> String? {
    guard let url = artwork?.url(width: artworkPixels, height: artworkPixels),
          url.scheme == "https" || url.scheme == "http" else { return nil }
    return url.absoluteString
  }

  /// Covers for library songs whose own artwork isn't downloadable: the
  /// catalog's, one request per 100 albums.
  private func fillCatalogArtwork(_ infos: inout [SongInfo]) async throws {
    var firstByAlbum = [String: String]()
    for info in infos where info.artworkUrl == nil && !AppleMusicIds.isLibrary(info.id) {
      let key = "\(info.album ?? "")\u{0}\(info.albumArtist ?? info.artist)"
      if firstByAlbum[key] == nil { firstByAlbum[key] = info.id }
    }
    let ids = Array(Set(firstByAlbum.values))
    var urls = [String: String]()
    for start in stride(from: 0, to: ids.count, by: 100) {
      let chunk = ids[start..<min(start + 100, ids.count)].map { MusicItemID($0) }
      let request = MusicCatalogResourceRequest<Song>(matching: \.id, memberOf: chunk)
      guard let songs = try? await request.response().items else { continue }
      for song in songs { urls[song.id.rawValue] = Self.webURL(song.artwork) }
    }
    for index in infos.indices where infos[index].artworkUrl == nil {
      let key = "\(infos[index].album ?? "")\u{0}\(infos[index].albumArtist ?? infos[index].artist)"
      infos[index].artworkUrl = firstByAlbum[key].flatMap { urls[$0] }
    }
  }

  static func info(_ song: Song, id: String) -> SongInfo {
    SongInfo(
      id: id,
      title: song.title,
      artist: song.artistName,
      album: song.albumTitle,
      trackNumber: song.trackNumber,
      discNumber: song.discNumber,
      durationMs: (song.duration ?? 0) * 1000,
      year: song.releaseDate?.year,
      addedAt: song.libraryAddedDate?.milliseconds,
      artworkUrl: webURL(song.artwork)
    )
  }

  static func info(_ album: Album) -> AlbumInfo {
    AlbumInfo(
      id: album.id.rawValue,
      title: album.title,
      artist: album.artistName,
      year: album.releaseDate?.year,
      trackCount: album.trackCount,
      artworkUrl: webURL(album.artwork)
    )
  }

  static func info(_ artist: Artist) -> ArtistInfo {
    ArtistInfo(id: artist.id.rawValue, name: artist.name, artworkUrl: webURL(artist.artwork))
  }
}

/// Songs the player needs, by the ids SYNQ stores; kept once fetched.
@MainActor
final class SongCache {
  static let shared = SongCache()
  private var songs = [String: Song]()

  /// The songs for `ids`, in order; nil for one Apple Music doesn't have.
  func songs(for ids: [String]) async throws -> [Song?] {
    let missing = Array(Set(ids.filter { songs[$0] == nil }))
    let catalog = missing.filter { !AppleMusicIds.isLibrary($0) }
    for start in stride(from: 0, to: catalog.count, by: 100) {
      let chunk = catalog[start..<min(start + 100, catalog.count)].map { MusicItemID($0) }
      let request = MusicCatalogResourceRequest<Song>(matching: \.id, memberOf: chunk)
      for song in try await request.response().items { songs[song.id.rawValue] = song }
    }
    let library = missing.filter(AppleMusicIds.isLibrary)
    if !library.isEmpty {
      var request = MusicLibraryRequest<Song>()
      request.filter(matching: \.id, memberOf: library.map { MusicItemID(AppleMusicIds.libraryId($0)) })
      for song in try await request.response().items {
        songs[AppleMusicIds.libraryPrefix + song.id.rawValue] = song
      }
    }
    return ids.map { songs[$0] }
  }
}
