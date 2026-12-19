#if targetEnvironment(simulator)
import UIKit

/// The simulator has no Music app or library, so it gets a small made-up one
/// and a player that only keeps time, to work on the screens around them.
/// Device builds never compile this.
final class SimulatedLibrary: MusicLibrary {
  private static let grantedKey = "synq.appleMusic.simulatedAuthorization"

  private struct Album {
    let id: String
    let title: String
    let artist: String
    let artistId: String
    let year: Int
    let hue: CGFloat
    let songs: [String]
  }

  private let albumList: [Album] = [
    Album(
      id: "9001", title: "Night Drive", artist: "Glass Harbor", artistId: "8001", year: 2024, hue: 0.62,
      songs: ["Low Beams", "Overpass", "Sodium Light", "Exit 12"]),
    Album(
      id: "9002", title: "Paper Suns", artist: "Glass Harbor", artistId: "8001", year: 2021, hue: 0.08,
      songs: ["Paper Suns", "Kites", "Small Hours"]),
    Album(
      id: "9003", title: "Field Notes", artist: "Mara Vey", artistId: "8002", year: 2023, hue: 0.38,
      songs: ["Moss", "Lantern", "Tidewater", "Rook", "Afterglow"]),
  ]

  private lazy var songList: [SongInfo] = albumList.flatMap { album in
    album.songs.enumerated().map { index, title in
      SongInfo(
        id: "\(album.id)\(index + 1)", title: title, artist: album.artist, album: album.title,
        albumId: album.id, artistId: album.artistId, durationMs: Double(150 + index * 37) * 1000,
        trackNumber: index + 1, discNumber: 1, isCloud: true, artworkId: "\(album.id)\(index + 1)")
    }
  }

  func authorizationStatus() -> String {
    UserDefaults.standard.bool(forKey: Self.grantedKey) ? "authorized" : "notDetermined"
  }

  func requestAuthorization(_ done: @escaping (String) -> Void) {
    UserDefaults.standard.set(true, forKey: Self.grantedKey)
    done("authorized")
  }

  func songs() -> [SongInfo] { granted ? songList.sorted { $0.title < $1.title } : [] }

  func albums() -> [AlbumInfo] { granted ? albumList.map(info) : [] }

  func artists() -> [ArtistInfo] {
    guard granted else { return [] }
    let byArtist = Dictionary(grouping: albumList, by: \.artistId)
    return byArtist.values.compactMap { albums in
      guard let first = albums.first else { return nil }
      return ArtistInfo(
        id: first.artistId, name: first.artist, songCount: albums.reduce(0) { $0 + $1.songs.count },
        artworkId: "\(first.id)1")
    }.sorted { $0.name < $1.name }
  }

  func playlists() -> [PlaylistInfo] {
    guard granted else { return [] }
    return [PlaylistInfo(id: "7001", name: "Late Night", songCount: lateNight().count, artworkId: "90031")]
  }

  func albumSongs(_ id: String) -> [SongInfo] { songList.filter { $0.albumId == id } }
  func artistSongs(_ id: String) -> [SongInfo] { songList.filter { $0.artistId == id } }
  func artistAlbums(_ id: String) -> [AlbumInfo] { albumList.filter { $0.artistId == id }.map(info) }
  func playlistSongs(_ id: String) -> [SongInfo] { id == "7001" ? lateNight() : [] }

  func artwork(_ songId: String, pixels: CGFloat) -> UIImage? {
    guard let album = albumList.first(where: { songId.hasPrefix($0.id) }) else { return nil }
    let size = CGSize(width: pixels, height: pixels)
    return UIGraphicsImageRenderer(size: size).image { context in
      let colors = [
        UIColor(hue: album.hue, saturation: 0.55, brightness: 0.85, alpha: 1).cgColor,
        UIColor(hue: album.hue + 0.08, saturation: 0.7, brightness: 0.35, alpha: 1).cgColor,
      ]
      let gradient = CGGradient(
        colorsSpace: CGColorSpaceCreateDeviceRGB(), colors: colors as CFArray, locations: [0, 1])!
      context.cgContext.drawLinearGradient(
        gradient, start: .zero, end: CGPoint(x: size.width, y: size.height), options: [])
    }
  }

  func duration(_ id: String) -> Double { songList.first { $0.id == id }?.durationMs ?? 180_000 }

  private var granted: Bool { authorizationStatus() == "authorized" }

  private func lateNight() -> [SongInfo] {
    ["90011", "90033", "90021", "90035", "90013"].compactMap { id in songList.first { $0.id == id } }
  }

  private func info(_ album: Album) -> AlbumInfo {
    AlbumInfo(
      id: album.id, title: album.title, artist: album.artist, artistId: album.artistId, year: album.year,
      songCount: album.songs.count, artworkId: "\(album.id)1")
  }
}

/// Keeps time over a queue of ids, the way the queue player reports it.
final class SimulatedPlayer: MusicQueuePlayer {
  var onChange: (() -> Void)?
  var onError: ((String) -> Void)?

  private let library: SimulatedLibrary
  private var queue: [String] = []
  private var index = 0
  private var repeatMode = "off"
  private var playing = false
  /// Where the song was when it last started or paused, and when that was.
  private var anchorMs: Double = 0
  private var anchorTime = Date()
  private var timer: Timer?

  init(library: SimulatedLibrary) {
    self.library = library
  }

  var isPlaying: Bool { playing }

  private var current: String? { queue.indices.contains(index) ? queue[index] : nil }

  private var positionMs: Double {
    playing ? anchorMs + Date().timeIntervalSince(anchorTime) * 1000 : anchorMs
  }

  var snapshot: QueueSnapshot {
    QueueSnapshot(
      status: current == nil ? "idle" : playing ? "playing" : "paused",
      songId: current,
      positionMs: positionMs,
      durationMs: current.map(library.duration) ?? 0)
  }

  func play(ids: [String], start: Int) {
    queue = ids
    index = min(max(start, 0), max(ids.count - 1, 0))
    startSong(playing: true)
  }

  func reorder(ids: [String], index: Int) {
    queue = ids
    self.index = index
    onChange?()
  }

  func insert(ids: [String], after index: Int, queue order: [String]) {
    queue = order
    queue.insert(contentsOf: ids, at: min(index + 1, queue.count))
    onChange?()
  }

  func resume() {
    guard current != nil, !playing else { return }
    anchorTime = Date()
    playing = true
    tick()
    onChange?()
  }

  func pause() {
    guard playing else { return }
    anchorMs = positionMs
    playing = false
    timer?.invalidate()
    onChange?()
  }

  func next() {
    if index + 1 < queue.count {
      index += 1
    } else if repeatMode == "all" {
      index = 0
    } else {
      return
    }
    startSong(playing: true)
  }

  func previous() {
    if positionMs > 3000 || index == 0 {
      seek(toMs: 0)
      return
    }
    index -= 1
    startSong(playing: true)
  }

  func skip(to id: String) {
    guard let found = queue.firstIndex(of: id) else { return }
    index = found
    startSong(playing: true)
  }

  func seek(toMs: Double) {
    anchorMs = max(0, toMs)
    anchorTime = Date()
    onChange?()
  }

  func setRepeat(_ mode: String) {
    repeatMode = mode
  }

  private func startSong(playing: Bool) {
    anchorMs = 0
    anchorTime = Date()
    self.playing = playing
    tick()
    onChange?()
  }

  /// Moves on when the song's time is up.
  private func tick() {
    timer?.invalidate()
    guard playing, let current else { return }
    let remaining = max(0.05, (library.duration(current) - positionMs) / 1000)
    timer = Timer.scheduledTimer(withTimeInterval: remaining, repeats: false) { [weak self] _ in
      guard let self else { return }
      if self.repeatMode == "one" {
        self.startSong(playing: true)
      } else if self.index + 1 < self.queue.count || self.repeatMode == "all" {
        self.next()
      } else {
        self.anchorMs = self.library.duration(current)
        self.playing = false
        self.onChange?()
      }
    }
  }
}
#endif
