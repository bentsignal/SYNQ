import Foundation

/// Native code that plays without JavaScript (Siri, which can launch the app
/// in the background before React Native has started), through the shared
/// engine (`PlaybackHub`).
@MainActor
public enum SynqPlayback {
  /// Called after native code plays a queue of its own, so the module can tell
  /// JavaScript to take it over.
  static var onExternalPlay: (@MainActor () -> Void)?

  public static var engine: AudioEngine { PlaybackHub.shared.engine }

  /// Plays what is queued. False when nothing is.
  @discardableResult
  public static func resume() -> Bool {
    guard !engine.tracks.isEmpty else { return false }
    engine.play()
    return true
  }

  /// Replaces the queue and plays, from native code. `handoff` is what
  /// JavaScript needs to take the queue over (opaque here); it reads it with
  /// `takeExternalPlay()`, now if it is running or when it starts.
  public static func playExternally(
    _ tracks: [Track],
    startIndex: Int,
    positionMs: Double?,
    repeatMode: String?,
    handoff: String
  ) {
    ExternalPlays.shared.store(handoff)
    if let mode = repeatMode.flatMap(RepeatMode.init(rawValue:)) {
      engine.setRepeatMode(mode)
    }
    engine.setQueue(tracks, startIndex: startIndex, positionMs: positionMs, play: true)
    onExternalPlay?()
  }

}

/// The handoff of the last queue native code played, until JavaScript takes it.
/// Read from the JavaScript thread, written on main.
final class ExternalPlays: @unchecked Sendable {
  static let shared = ExternalPlays()

  private let lock = NSLock()
  private var pending: String?

  func store(_ handoff: String) {
    lock.lock()
    pending = handoff
    lock.unlock()
  }

  func take() -> String? {
    lock.lock()
    defer { lock.unlock() }
    let handoff = pending
    pending = nil
    return handoff
  }
}
