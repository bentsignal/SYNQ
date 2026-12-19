import ExpoModulesCore
import UIKit

/// The Apple Music library on this device, and a queue player for it.
/// JavaScript: `src/features/apple-music/native.ts`.
public final class SynqAppleMusicModule: Module {
  #if targetEnvironment(simulator)
  private let library = SimulatedLibrary()
  /// Made on first use, on the main thread like everything that touches it.
  private lazy var player: MusicQueuePlayer = SimulatedPlayer(library: library)
  private static let simulated = true
  #else
  private let library = DeviceLibrary()
  /// Made on first use, on the main thread like everything that touches it.
  private lazy var player: MusicQueuePlayer = DevicePlayer(library: library)
  private static let simulated = false
  #endif
  private var progressTimer: Timer?

  public func definition() -> ModuleDefinition {
    Name("SynqAppleMusic")

    /// Named apart from `@synq/audio`'s `state`, `progress`, and `error`.
    Events("appleMusicState", "appleMusicProgress", "appleMusicError")

    /// The simulator's made-up library (`SimulatedMusic.swift`).
    Constants(["simulated": Self.simulated])

    Function("authorizationStatus") { () -> String in
      self.library.authorizationStatus()
    }

    AsyncFunction("requestAuthorization") { (promise: Promise) in
      self.library.requestAuthorization { status in promise.resolve(status) }
    }

    AsyncFunction("songs") { () -> [[String: Any]] in
      self.library.songs().map(\.dictionary)
    }
    AsyncFunction("albums") { () -> [[String: Any]] in
      self.library.albums().map(\.dictionary)
    }
    AsyncFunction("artists") { () -> [[String: Any]] in
      self.library.artists().map(\.dictionary)
    }
    AsyncFunction("playlists") { () -> [[String: Any]] in
      self.library.playlists().map(\.dictionary)
    }
    AsyncFunction("albumSongs") { (id: String) -> [[String: Any]] in
      self.library.albumSongs(id).map(\.dictionary)
    }
    AsyncFunction("artistSongs") { (id: String) -> [[String: Any]] in
      self.library.artistSongs(id).map(\.dictionary)
    }
    AsyncFunction("artistAlbums") { (id: String) -> [[String: Any]] in
      self.library.artistAlbums(id).map(\.dictionary)
    }
    AsyncFunction("playlistSongs") { (id: String) -> [[String: Any]] in
      self.library.playlistSongs(id).map(\.dictionary)
    }

    /// The song's cover as a JPEG file in Caches, written once per size.
    AsyncFunction("artwork") { (songId: String, pixels: Int) -> String? in
      let file = Self.artworkDirectory.appendingPathComponent("\(songId)-\(pixels).jpg")
      if FileManager.default.fileExists(atPath: file.path) { return file.absoluteString }
      guard let image = self.library.artwork(songId, pixels: CGFloat(pixels)),
        let data = image.jpegData(compressionQuality: 0.85)
      else { return nil }
      try FileManager.default.createDirectory(at: Self.artworkDirectory, withIntermediateDirectories: true)
      try data.write(to: file, options: .atomic)
      return file.absoluteString
    }

    AsyncFunction("play") { (ids: [String], start: Int) in
      self.attach()
      self.player.play(ids: ids, start: start)
    }.runOnQueue(.main)

    AsyncFunction("reorder") { (ids: [String], index: Int) in
      self.player.reorder(ids: ids, index: index)
    }.runOnQueue(.main)

    AsyncFunction("insert") { (ids: [String], after: Int, queue: [String]) in
      self.attach()
      self.player.insert(ids: ids, after: after, queue: queue)
    }.runOnQueue(.main)

    AsyncFunction("resume") {
      self.attach()
      self.player.resume()
    }.runOnQueue(.main)

    AsyncFunction("pause") {
      self.player.pause()
    }.runOnQueue(.main)

    AsyncFunction("next") {
      self.player.next()
    }.runOnQueue(.main)

    AsyncFunction("previous") {
      self.player.previous()
    }.runOnQueue(.main)

    AsyncFunction("skipTo") { (id: String) in
      self.player.skip(to: id)
    }.runOnQueue(.main)

    AsyncFunction("seekTo") { (positionMs: Double) in
      self.player.seek(toMs: positionMs)
    }.runOnQueue(.main)

    AsyncFunction("setRepeatMode") { (mode: String) in
      self.player.setRepeat(mode)
    }.runOnQueue(.main)

    AsyncFunction("getState") { () -> [String: Any] in
      self.player.snapshot.dictionary
    }.runOnQueue(.main)

    OnDestroy {
      DispatchQueue.main.async { [progressTimer] in progressTimer?.invalidate() }
    }
  }

  private var attached = false

  /// Starts sending the player's changes, on its first use.
  private func attach() {
    guard !attached else { return }
    attached = true
    player.onChange = { [weak self] in self?.playerChanged() }
    player.onError = { [weak self] message in
      self?.sendEvent("appleMusicError", ["message": message])
    }
  }

  private func playerChanged() {
    let snapshot = player.snapshot
    sendEvent("appleMusicState", snapshot.dictionary)
    sendEvent("appleMusicProgress", ["positionMs": snapshot.positionMs, "durationMs": snapshot.durationMs])
    if player.isPlaying {
      guard progressTimer == nil else { return }
      progressTimer = Timer.scheduledTimer(withTimeInterval: 0.5, repeats: true) { [weak self] _ in
        guard let self else { return }
        let now = self.player.snapshot
        self.sendEvent("appleMusicProgress", ["positionMs": now.positionMs, "durationMs": now.durationMs])
      }
    } else {
      progressTimer?.invalidate()
      progressTimer = nil
    }
  }

  private static let artworkDirectory = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
    .appendingPathComponent("AppleMusicArtwork", isDirectory: true)
}
