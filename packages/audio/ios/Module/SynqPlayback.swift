import Foundation

/// The app's one playback engine, shared by the JavaScript module and native
/// code that plays without JavaScript (Siri, which can launch the app in the
/// background before React Native has started).
@MainActor
public enum SynqPlayback {
  private static var instance: AudioEngine?

  /// Called after native code plays a queue of its own, so the module can tell
  /// JavaScript to take it over.
  static var onExternalPlay: (@MainActor () -> Void)?

  /// The engine, created on first use.
  public static var engine: AudioEngine {
    if let instance { return instance }
    let engine = AudioEngine(environment: .live)
    instance = engine
    return engine
  }

  /// Whether something is queued, so playing would resume it.
  public static var hasQueue: Bool {
    !(instance?.tracks.isEmpty ?? true)
  }

  /// Plays what is queued. False when nothing is.
  @discardableResult
  public static func resume() -> Bool {
    guard let instance, !instance.tracks.isEmpty else { return false }
    instance.play()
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

  /// Stops and releases the engine (the module going away, as on a reload).
  static func release() {
    instance?.tearDown()
    instance = nil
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
