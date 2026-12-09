import Foundation
import Intents
import OSLog
import SynqAudio

/// Siri requests and their outcome, in the phone's log (Console.app).
let siriLog = Logger(subsystem: "com.directedbyshawn.synq", category: "siri")

/// SiriKit's media intents, handled in the app (`AppDelegate`, through the
/// `with-siri` config plugin): "Play <playlist / album / artist / song> in
/// SYNQ", "Shuffle my liked songs in SYNQ", and a plain "Play SYNQ" to resume,
/// on the lock screen or with the app closed.
public enum SiriIntents {
  /// `application(_:handlerFor:)`. iOS launches the app in the background to
  /// ask it, so the handler already runs in the app and plays itself.
  public static func handler(for intent: INIntent) -> Any? {
    intent is INPlayMediaIntent ? PlayMediaHandler() : nil
  }
}

final class PlayMediaHandler: NSObject, INPlayMediaIntentHandling {
  func resolveMediaItems(
    for intent: INPlayMediaIntent,
    with completion: @escaping ([INPlayMediaMediaItemResolutionResult]) -> Void
  ) {
    guard let library = Library(), let match = MediaResolver.resolve(intent.mediaSearch, in: library) else {
      siriLog.notice("resolve: nothing matched")
      completion([.unsupported()])
      return
    }
    siriLog.notice("resolve: \(match.selection.identifier, privacy: .public)")
    completion(INPlayMediaMediaItemResolutionResult.successes(with: [match.mediaItem]))
  }

  /// Plays here and answers `.success`. Not `.handleInApp`: that sends the
  /// intent on to `application(_:handle:completionHandler:)`, which iOS 27
  /// no longer calls, and Siri says something went wrong.
  func handle(intent: INPlayMediaIntent, completion: @escaping (INPlayMediaIntentResponse) -> Void) {
    let playing = runOnMain { PlayMediaHandler.play(intent) }
    siriLog.notice("handle: \(playing ? "playing" : "nothing to play", privacy: .public)")
    completion(INPlayMediaIntentResponse(code: playing ? .success : .failureNoUnplayedContent, userActivity: nil))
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
