import Foundation

/// The app's one playback engine, shared by everything that plays: the Expo
/// module (JavaScript) and native entry points that run without JavaScript,
/// such as CarPlay, which can launch the app in the background before React
/// Native ever starts. The engine is created on first use and lives as long as
/// the process, so a JavaScript reload no longer stops playback.
@MainActor
public final class PlaybackHub {
  public static let shared = PlaybackHub()

  private var observers: [UUID: @MainActor (EngineEvent) -> Void] = [:]

  public private(set) lazy var engine: AudioEngine = {
    let engine = AudioEngine(environment: .live)
    engine.onEvent = { [weak self] event in self?.broadcast(event) }
    return engine
  }()

  private init() {}

  /// Calls `observer` with every engine event until the token is removed.
  @discardableResult
  public func observe(_ observer: @escaping @MainActor (EngineEvent) -> Void) -> UUID {
    let token = UUID()
    observers[token] = observer
    return token
  }

  public func removeObserver(_ token: UUID) {
    observers.removeValue(forKey: token)
  }

  private func broadcast(_ event: EngineEvent) {
    for observer in observers.values { observer(event) }
  }
}
