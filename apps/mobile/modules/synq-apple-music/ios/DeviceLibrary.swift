import MediaPlayer
import UIKit

/// The device's music library (`MPMediaLibrary`): everything in the Music
/// app, including songs added from Apple Music that stream from iCloud.
/// Reading it needs only the user's permission, no developer token.
final class DeviceLibrary: MusicLibrary {
  /// Items by persistent id, from every read, so a queue of thousands of
  /// songs doesn't query the library once per song.
  private var items: [MPMediaEntityPersistentID: MPMediaItem] = [:]
  private let lock = NSLock()

  func authorizationStatus() -> String {
    Self.name(MPMediaLibrary.authorizationStatus())
  }

  func requestAuthorization(_ done: @escaping (String) -> Void) {
    MPMediaLibrary.requestAuthorization { status in done(Self.name(status)) }
  }

  private static func name(_ status: MPMediaLibraryAuthorizationStatus) -> String {
    switch status {
    case .authorized: return "authorized"
    case .denied: return "denied"
    case .restricted: return "restricted"
    case .notDetermined: return "notDetermined"
    @unknown default: return "denied"
    }
  }

  private var authorized: Bool { MPMediaLibrary.authorizationStatus() == .authorized }

  func songs() -> [SongInfo] {
    guard authorized else { return [] }
    return remember(MPMediaQuery.songs().items ?? []).map(Self.song)
  }

  func albums() -> [AlbumInfo] {
    guard authorized else { return [] }
    return (MPMediaQuery.albums().collections ?? []).compactMap(Self.album)
  }

  func artists() -> [ArtistInfo] {
    guard authorized else { return [] }
    let query = MPMediaQuery.songs()
    query.groupingType = .albumArtist
    return (query.collections ?? []).compactMap { collection in
      guard let item = collection.representativeItem else { return nil }
      let name = item.albumArtist ?? item.artist ?? "Unknown Artist"
      return ArtistInfo(
        id: String(item.albumArtistPersistentID),
        name: name.isEmpty ? "Unknown Artist" : name,
        songCount: collection.count,
        artworkId: Self.artworkId(collection.items)
      )
    }
  }

  func playlists() -> [PlaylistInfo] {
    guard authorized else { return [] }
    return (MPMediaQuery.playlists().collections ?? []).compactMap { collection in
      guard let playlist = collection as? MPMediaPlaylist else { return nil }
      return PlaylistInfo(
        id: String(playlist.persistentID),
        name: playlist.name ?? "Playlist",
        songCount: playlist.count,
        artworkId: Self.artworkId(playlist.items)
      )
    }
  }

  func albumSongs(_ id: String) -> [SongInfo] {
    let found = query(MPMediaQuery.songs(), id, MPMediaItemPropertyAlbumPersistentID)
    return remember(found).sorted(by: Self.trackOrder).map(Self.song)
  }

  func artistSongs(_ id: String) -> [SongInfo] {
    let found = query(MPMediaQuery.songs(), id, MPMediaItemPropertyAlbumArtistPersistentID)
    return remember(found).map(Self.song)
  }

  func artistAlbums(_ id: String) -> [AlbumInfo] {
    guard authorized, let persistentId = UInt64(id) else { return [] }
    let albums = MPMediaQuery.albums()
    albums.addFilterPredicate(
      MPMediaPropertyPredicate(
        value: NSNumber(value: persistentId), forProperty: MPMediaItemPropertyAlbumArtistPersistentID))
    return (albums.collections ?? []).compactMap(Self.album)
  }

  func playlistSongs(_ id: String) -> [SongInfo] {
    guard authorized, let persistentId = UInt64(id) else { return [] }
    let playlists = MPMediaQuery.playlists()
    playlists.addFilterPredicate(
      MPMediaPropertyPredicate(
        value: NSNumber(value: persistentId), forProperty: MPMediaPlaylistPropertyPersistentID))
    let playlist = playlists.collections?.first
    return remember(playlist?.items ?? []).map(Self.song)
  }

  func artwork(_ songId: String, pixels: CGFloat) -> UIImage? {
    guard let item = item(songId), let artwork = item.artwork else { return nil }
    return artwork.image(at: CGSize(width: pixels, height: pixels))
  }

  /// The items for these ids, in order, skipping any that left the library.
  func mediaItems(_ ids: [String]) -> [MPMediaItem] {
    let missing = ids.compactMap(UInt64.init).filter { known($0) == nil }
    // Many unknown songs: one read of the whole library beats one query each.
    if missing.count > 20 {
      _ = remember(MPMediaQuery.songs().items ?? [])
    } else {
      for id in missing { _ = item(String(id)) }
    }
    return ids.compactMap { UInt64($0).flatMap(known) }
  }

  func item(_ id: String) -> MPMediaItem? {
    guard let persistentId = UInt64(id) else { return nil }
    if let cached = known(persistentId) { return cached }
    guard authorized else { return nil }
    return remember(query(MPMediaQuery.songs(), id, MPMediaItemPropertyPersistentID)).first
  }

  private func known(_ id: MPMediaEntityPersistentID) -> MPMediaItem? {
    lock.lock()
    defer { lock.unlock() }
    return items[id]
  }

  private func remember(_ found: [MPMediaItem]) -> [MPMediaItem] {
    lock.lock()
    for item in found { items[item.persistentID] = item }
    lock.unlock()
    return found
  }

  private func query(_ query: MPMediaQuery, _ id: String, _ property: String) -> [MPMediaItem] {
    guard authorized, let persistentId = UInt64(id) else { return [] }
    query.addFilterPredicate(MPMediaPropertyPredicate(value: NSNumber(value: persistentId), forProperty: property))
    return query.items ?? []
  }

  private static func trackOrder(_ a: MPMediaItem, _ b: MPMediaItem) -> Bool {
    if a.discNumber != b.discNumber { return a.discNumber < b.discNumber }
    return a.albumTrackNumber < b.albumTrackNumber
  }

  /// One of the first few `items` with a cover (reading each is a fetch).
  private static func artworkId(_ items: [MPMediaItem]) -> String? {
    items.prefix(5).first { $0.artwork != nil }.map { String($0.persistentID) }
  }

  private static func song(_ item: MPMediaItem) -> SongInfo {
    let title = item.title ?? "Untitled"
    let artist = item.artist ?? item.albumArtist ?? "Unknown Artist"
    return SongInfo(
      id: String(item.persistentID),
      title: title.isEmpty ? "Untitled" : title,
      artist: artist.isEmpty ? "Unknown Artist" : artist,
      album: item.albumTitle ?? "",
      albumId: item.albumPersistentID == 0 ? nil : String(item.albumPersistentID),
      artistId: item.albumArtistPersistentID == 0 ? nil : String(item.albumArtistPersistentID),
      durationMs: (item.playbackDuration * 1000).rounded(),
      trackNumber: item.albumTrackNumber,
      discNumber: item.discNumber,
      isCloud: item.isCloudItem,
      artworkId: item.artwork == nil ? nil : String(item.persistentID)
    )
  }

  private static func album(_ collection: MPMediaItemCollection) -> AlbumInfo? {
    guard let item = collection.representativeItem else { return nil }
    let title = item.albumTitle ?? "Unknown Album"
    let artist = item.albumArtist ?? item.artist ?? "Unknown Artist"
    let year = item.releaseDate.map { Calendar.current.component(.year, from: $0) }
    return AlbumInfo(
      id: String(item.albumPersistentID),
      title: title.isEmpty ? "Unknown Album" : title,
      artist: artist.isEmpty ? "Unknown Artist" : artist,
      artistId: item.albumArtistPersistentID == 0 ? nil : String(item.albumArtistPersistentID),
      year: year,
      songCount: collection.count,
      artworkId: artworkId(collection.items)
    )
  }
}
