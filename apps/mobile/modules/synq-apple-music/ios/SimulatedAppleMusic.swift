#if targetEnvironment(simulator)
import Foundation
import MusicKit
import SynqAudio

/// The simulator can't reach Apple Music, so it gets a small made-up library
/// and catalog, with covers, and a player that keeps time without sound:
/// enough to try every screen and the queue.
struct SimulatedSource: AppleMusicSource {
  private static let authorizationKey = "synqSimulatedAppleMusicAuthorization"

  private static func song(_ id: String, _ title: String, _ artist: String, _ album: String, _ track: Int, _ seconds: Double, _ year: Int = 2024) -> SongInfo {
    SongInfo(
      id: id, title: title, artist: artist, album: album, albumArtist: artist, albumId: "a-\(album)",
      trackNumber: track, discNumber: 1, durationMs: seconds * 1000, year: year, addedAt: nil,
      artworkUrl: "https://picsum.photos/seed/\(album.replacingOccurrences(of: " ", with: "-"))/600"
    )
  }

  static let library: [SongInfo] = [
    song("9001", "Overpass", "Glass Harbor", "Night Drive", 1, 214),
    song("9002", "Sodium Lights", "Glass Harbor", "Night Drive", 2, 187),
    song("9003", "Exit 14", "Glass Harbor", "Night Drive", 3, 241),
    song("9011", "Kites", "Glass Harbor", "Paper Suns", 1, 198, 2021),
    song("9012", "Paper Suns", "Glass Harbor", "Paper Suns", 2, 226, 2021),
    song("9021", "Field Notes", "Mara Vey", "Field Notes", 1, 175, 2023),
    song("9022", "Wren", "Mara Vey", "Field Notes", 2, 203, 2023),
    song("library:77", "Voice Memo Demo", "Mara Vey", "Demos", 1, 92, 2025),
  ]

  static let catalog: [SongInfo] = library.filter { !AppleMusicIds.isLibrary($0.id) } + [
    song("9101", "Low Tide", "Orla Quinn", "Saltwater", 1, 232, 2022),
    song("9102", "Undertow", "Orla Quinn", "Saltwater", 2, 205, 2022),
    song("9103", "Harbor Lights", "Orla Quinn", "Saltwater", 3, 249, 2022),
    song("9201", "Glass Animals", "Paper Moth", "Static Bloom", 1, 188, 2020),
  ]

  func authorizationStatus() -> String {
    UserDefaults.standard.string(forKey: Self.authorizationKey) ?? "notDetermined"
  }

  func requestAuthorization() async -> String {
    // The catalog is real in the simulator (`search`), and needs this.
    _ = await MusicAuthorization.request()
    UserDefaults.standard.set("authorized", forKey: Self.authorizationKey)
    return "authorized"
  }

  func subscription() async -> SubscriptionInfo {
    SubscriptionInfo(canPlayCatalogContent: true, canBecomeSubscriber: false, hasCloudLibraryEnabled: true)
  }

  func librarySongs() async throws -> [SongInfo] {
    guard authorizationStatus() == "authorized" else { throw AppleMusicError.notAuthorized }
    try await Task.sleep(nanoseconds: 400_000_000)
    return Self.library
  }

  func libraryPlaylists() async throws -> [PlaylistInfo] {
    [PlaylistInfo(id: "p.late", name: "Late Night", songIds: ["9003", "9022", "9001", "9012"])]
  }

  /// Apple Music's real catalog when the simulator can reach it (it can't
  /// play it), so search, covers, and catalog pages are tested for real;
  /// the made-up one otherwise.
  func search(_ term: String, limit: Int) async throws -> SearchResults {
    if let real = try? await MusicKitSource().search(term, limit: limit) { return real }
    try await Task.sleep(nanoseconds: 300_000_000)
    let query = term.lowercased()
    let songs = Self.catalog.filter {
      [$0.title, $0.artist, $0.album ?? ""].contains { $0.lowercased().contains(query) }
    }
    var albums = [String: AlbumInfo]()
    var artists = [String: ArtistInfo]()
    for song in songs {
      let album = song.album ?? ""
      albums[album] = AlbumInfo(
        id: "a-\(album)", title: album, artist: song.artist, year: song.year,
        trackCount: Self.catalog.filter { $0.album == album }.count, artworkUrl: song.artworkUrl
      )
      artists[song.artist] = ArtistInfo(id: "r-\(song.artist)", name: song.artist, artworkUrl: song.artworkUrl)
    }
    return SearchResults(
      songs: Array(songs.prefix(limit)),
      albums: albums.values.sorted { $0.title < $1.title },
      artists: artists.values.sorted { $0.name < $1.name }
    )
  }

  func album(_ id: String) async throws -> (AlbumInfo, [SongInfo])? {
    if !id.hasPrefix("a-") { return try await MusicKitSource().album(id) }
    let songs = Self.catalog.filter { $0.albumId == id }
    guard let first = songs.first else { return nil }
    let album = AlbumInfo(
      id: id, title: first.album ?? "", artist: first.artist, year: first.year,
      trackCount: songs.count, artworkUrl: first.artworkUrl
    )
    return (album, songs)
  }

  func artist(_ id: String) async throws -> (ArtistInfo, [SongInfo], [AlbumInfo])? {
    if !id.hasPrefix("r-") { return try await MusicKitSource().artist(id) }
    let songs = Self.catalog.filter { "r-\($0.artist)" == id }
    guard let first = songs.first else { return nil }
    var albums = [String: AlbumInfo]()
    for song in songs {
      albums[song.albumId ?? ""] = AlbumInfo(
        id: song.albumId ?? "", title: song.album ?? "", artist: song.artist, year: song.year,
        trackCount: songs.filter { $0.albumId == song.albumId }.count, artworkUrl: song.artworkUrl
      )
    }
    return (
      ArtistInfo(id: id, name: first.artist, artworkUrl: first.artworkUrl),
      songs,
      albums.values.sorted { $0.title < $1.title }
    )
  }

  func addToLibrary(_ ids: [String]) async throws {}
}

/// Keeps time with a timer, as if it were playing.
@MainActor
final class SimulatedStreamPlayer: StreamPlayer {
  var onEvent: (@MainActor (StreamPlayerEvent) -> Void)?
  var repeatsOne = false
  private(set) var isPlaying = false
  private(set) var isLoading = false
  private(set) var positionMs: Double = 0
  private var run = [String]()
  private var index = 0
  private var timer: Timer?
  private var generation = 0

  var durationMs: Double {
    guard run.indices.contains(index) else { return 0 }
    return SimulatedSource.catalog.first { $0.id == run[index] }?.durationMs
      ?? SimulatedSource.library.first { $0.id == run[index] }?.durationMs
      ?? 180_000
  }

  func load(_ ids: [String], index: Int, positionMs: Double, play: Bool) {
    run = ids
    self.index = index
    self.positionMs = positionMs
    generation += 1
    let generation = generation
    if play {
      isLoading = true
      onEvent?(.changed)
      // Like a stream starting.
      DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) { [weak self] in
        guard let self, self.generation == generation, self.isLoading else { return }
        self.isLoading = false
        self.start()
      }
    } else {
      onEvent?(.changed)
    }
  }

  func skip(to index: Int, play: Bool) {
    self.index = index
    positionMs = 0
    if play { start() } else { onEvent?(.changed) }
  }

  func replaceUpcoming(_ ids: [String]) {
    guard run.indices.contains(index) else { return }
    run = [run[index]] + ids
    index = 0
  }

  func play() { start() }

  func pause() {
    isPlaying = false
    isLoading = false
    timer?.invalidate()
    timer = nil
    onEvent?(.changed)
  }

  func stop() {
    generation += 1
    pause()
    run = []
  }

  func seek(toMs: Double) {
    positionMs = toMs
  }

  private func start() {
    isPlaying = true
    timer?.invalidate()
    timer = Timer.scheduledTimer(withTimeInterval: 0.25, repeats: true) { [weak self] _ in
      MainActor.assumeIsolated { self?.tick() }
    }
    onEvent?(.changed)
  }

  private func tick() {
    positionMs += 250
    guard positionMs >= durationMs else { return }
    positionMs = 0
    if repeatsOne { return }
    if index + 1 < run.count {
      index += 1
      onEvent?(.advanced(index: index))
    } else {
      pause()
      onEvent?(.ended)
    }
  }
}
#endif
