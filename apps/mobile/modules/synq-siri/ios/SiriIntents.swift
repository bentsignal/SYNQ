import Foundation
import Intents
import SynqAudio

/// SiriKit's media intents, handled in the app (`AppDelegate`, through the
/// `with-siri` config plugin): "Play <playlist / album / artist / song> in
/// SYNQ", "Shuffle my liked songs in SYNQ", and a plain "Play SYNQ" to resume,
/// on the lock screen or with the app closed.
public enum SiriIntents {
  /// `application(_:handlerFor:)`.
  public static func handler(for intent: INIntent) -> Any? {
    intent is INPlayMediaIntent ? PlayMediaHandler() : nil
  }

  /// `application(_:handle:completionHandler:)`: the intent was answered
  /// `.handleInApp`, so iOS has launched or woken the app to start playing.
  public static func handle(_ intent: INIntent, completion: @escaping (INIntentResponse) -> Void) {
    guard let intent = intent as? INPlayMediaIntent else {
      completion(INPlayMediaIntentResponse(code: .failure, userActivity: nil))
      return
    }
    let playing = runOnMain { PlayMediaHandler.play(intent) }
    completion(INPlayMediaIntentResponse(code: playing ? .success : .failureNoUnplayedContent, userActivity: nil))
  }
}

final class PlayMediaHandler: NSObject, INPlayMediaIntentHandling {
  func resolveMediaItems(
    for intent: INPlayMediaIntent,
    with completion: @escaping ([INPlayMediaMediaItemResolutionResult]) -> Void
  ) {
    guard let library = Library(), let match = MediaResolver.resolve(intent.mediaSearch, in: library) else {
      completion([.unsupported()])
      return
    }
    completion(INPlayMediaMediaItemResolutionResult.successes(with: [match.mediaItem]))
  }

  func handle(intent: INPlayMediaIntent, completion: @escaping (INPlayMediaIntentResponse) -> Void) {
    // Playback starts in the app, which iOS may launch in the background.
    completion(INPlayMediaIntentResponse(code: .handleInApp, userActivity: nil))
  }

  @MainActor
  static func play(_ intent: INPlayMediaIntent) -> Bool {
    let selection =
      intent.mediaItems?.first.flatMap { $0.identifier.flatMap(MediaSelection.init(identifier:)) }
      ?? Library().flatMap { MediaResolver.resolve(intent.mediaSearch, in: $0)?.selection }
      ?? .resume
    return SiriPlayback.play(selection, shuffle: intent.playShuffled, repeatMode: intent.playbackRepeatMode)
  }
}

private func runOnMain<T: Sendable>(_ body: @MainActor () -> T) -> T {
  if Thread.isMainThread { return MainActor.assumeIsolated(body) }
  return DispatchQueue.main.sync { MainActor.assumeIsolated(body) }
}
