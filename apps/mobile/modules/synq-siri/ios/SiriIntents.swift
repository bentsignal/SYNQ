import Foundation
import Intents
import OSLog
import SynqAudio
import SynqLibrary

/// Siri requests and their outcome, in the phone's log (Console.app).
let siriLog = Logger(subsystem: "com.directedbyshawn.synq", category: "siri")

/// SiriKit's media intents, handled in the app (`AppDelegate`, through the
/// `with-siri` config plugin), on the lock screen or with the app closed:
///
/// - `INPlayMediaIntent`: "Play <playlist / album / artist / song> in SYNQ",
///   "Shuffle my liked songs in SYNQ", and a plain "Play SYNQ" to resume.
/// - `INUpdateMediaAffinityIntent`: "I like this song", "Like this in SYNQ";
///   "I don't like this song" takes it out of Liked Songs.
/// - `INAddMediaIntent`: "Add this to my Road Trip playlist", making the
///   playlist when there's none.
///
/// Siri sends the last two to the app playing, so they work without "in
/// SYNQ" while SYNQ plays.
public enum SiriIntents {
  /// `application(_:handlerFor:)`. iOS launches the app in the background to
  /// ask it, so the handler already runs in the app and acts itself.
  public static func handler(for intent: INIntent) -> Any? {
    switch intent {
    case is INPlayMediaIntent: return PlayMediaHandler()
    case is INUpdateMediaAffinityIntent: return MediaAffinityHandler()
    case is INAddMediaIntent: return AddMediaHandler()
    default: return nil
    }
  }
}

final class PlayMediaHandler: NSObject, INPlayMediaIntentHandling {
  func resolveMediaItems(
    for intent: INPlayMediaIntent,
    with completion: @escaping ([INPlayMediaMediaItemResolutionResult]) -> Void
  ) {
    SiriRequestLog.add(
      "siri: shuffle=\(intent.playShuffled ?? false) \(intent.mediaSearch.map { "\($0)" } ?? "no search")"
        .split(whereSeparator: \.isWhitespace).joined(separator: " "))
    // Picked from the question below: Siri comes back with the item.
    if let picked = intent.mediaItems?.first, picked.identifier.flatMap(MediaSelection.init(identifier:)) != nil {
      SiriRequestLog.add("  picked \(picked.identifier ?? "")")
      completion(INPlayMediaMediaItemResolutionResult.successes(with: [picked]))
      return
    }
    switch Library().map({ MediaResolver.resolve(intent.mediaSearch, shuffle: intent.playShuffled, in: $0) }) ?? .nothing {
    case .play(let match):
      SiriRequestLog.add("  \(match.selection.identifier)")
      siriLog.notice("resolve: \(match.selection.identifier, privacy: .public)")
      completion(INPlayMediaMediaItemResolutionResult.successes(with: [match.mediaItem]))
    case .ask(let matches):
      SiriRequestLog.add("  ask which playlist")
      siriLog.notice("resolve: ask which playlist")
      completion([.disambiguation(with: matches.map(\.mediaItem))])
    case .nothing:
      SiriRequestLog.add("  nothing matched")
      siriLog.notice("resolve: nothing matched")
      completion([.unsupported()])
    }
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
      ?? Library().flatMap { MediaResolver.resolve(intent.mediaSearch, shuffle: intent.playShuffled, in: $0).match?.selection }
      ?? .resume
    return SiriPlayback.play(selection, shuffle: intent.playShuffled, repeatMode: intent.playbackRepeatMode)
  }
}

/// The song a like or an add means: the one playing ("this song"), or one
/// named ("I like Tidewater"). Albums, artists, and playlists can't be liked.
enum SongTarget {
  @MainActor
  static func resolve(_ search: INMediaSearch?, items: [INMediaItem]?) -> HandsFree.Song? {
    if let id = items?.first?.identifier.flatMap(songId(identifier:)),
      let title = LibraryStore.app.songTitle(id)
    {
      return HandsFree.Song(id: id, title: title)
    }
    guard let search, search.reference != .currentlyPlaying,
      let name = search.mediaName, !MediaResolver.normalized(name).isEmpty
    else {
      return HandsFree.currentSong()
    }
    switch search.mediaType {
    case .unknown, .song, .music: break
    default: return nil
    }
    guard let library = Library(), let match = MediaResolver.song(name, artist: search.artistName, in: library),
      case .library(let songId?) = match.selection
    else { return nil }
    return HandsFree.Song(id: songId, title: match.title)
  }

  static func mediaItem(_ song: HandsFree.Song) -> INMediaItem {
    INMediaItem(identifier: "song:\(song.id)", title: song.title, type: .song, artwork: nil)
  }

  private static func songId(identifier: String) -> Int? {
    guard identifier.hasPrefix("song:") else { return nil }
    return Int(identifier.dropFirst(5))
  }
}

final class MediaAffinityHandler: NSObject, INUpdateMediaAffinityIntentHandling {
  func resolveMediaItems(
    for intent: INUpdateMediaAffinityIntent,
    with completion: @escaping ([INUpdateMediaAffinityMediaItemResolutionResult]) -> Void
  ) {
    guard let song = runOnMain({ SongTarget.resolve(intent.mediaSearch, items: intent.mediaItems) }) else {
      siriLog.notice("like: no song")
      completion([.unsupported()])
      return
    }
    completion(INUpdateMediaAffinityMediaItemResolutionResult.successes(with: [SongTarget.mediaItem(song)]))
  }

  func resolveAffinityType(
    for intent: INUpdateMediaAffinityIntent,
    with completion: @escaping (INMediaAffinityTypeResolutionResult) -> Void
  ) {
    completion(.success(with: intent.affinityType == .dislike ? .dislike : .like))
  }

  func handle(
    intent: INUpdateMediaAffinityIntent,
    completion: @escaping (INUpdateMediaAffinityIntentResponse) -> Void
  ) {
    let liked = intent.affinityType != .dislike
    let result = runOnMain { () -> HandsFree.LikeResult in
      guard let song = SongTarget.resolve(intent.mediaSearch, items: intent.mediaItems) else { return .noSong }
      return HandsFree.setLiked(song, liked)
    }
    siriLog.notice("like: \(String(describing: result), privacy: .public)")
    let code: INUpdateMediaAffinityIntentResponseCode
    switch result {
    case .done: code = .success
    case .noSong, .failed: code = .failure
    }
    completion(INUpdateMediaAffinityIntentResponse(code: code, userActivity: nil))
  }
}

final class AddMediaHandler: NSObject, INAddMediaIntentHandling {
  func resolveMediaItems(
    for intent: INAddMediaIntent,
    with completion: @escaping ([INAddMediaMediaItemResolutionResult]) -> Void
  ) {
    guard let song = runOnMain({ SongTarget.resolve(intent.mediaSearch, items: intent.mediaItems) }) else {
      siriLog.notice("add: no song")
      completion([.unsupported()])
      return
    }
    completion(INAddMediaMediaItemResolutionResult.successes(with: [SongTarget.mediaItem(song)]))
  }

  /// A playlist by any name: one that doesn't exist yet is made. With none
  /// named, Siri asks which.
  func resolveMediaDestination(
    for intent: INAddMediaIntent,
    with completion: @escaping (INAddMediaMediaDestinationResolutionResult) -> Void
  ) {
    guard let destination = intent.mediaDestination, playlistName(destination) != "" else {
      completion(.needsValue())
      return
    }
    completion(INAddMediaMediaDestinationResolutionResult(
      mediaDestinationResolutionResult: .success(with: destination)))
  }

  func handle(intent: INAddMediaIntent, completion: @escaping (INAddMediaIntentResponse) -> Void) {
    let result = runOnMain { () -> HandsFree.AddResult in
      guard let song = SongTarget.resolve(intent.mediaSearch, items: intent.mediaItems) else { return .noSong }
      guard let destination = intent.mediaDestination, let name = playlistName(destination) else {
        // "Add this to my library": every song already is.
        return .alreadyThere(song, playlist: "Library")
      }
      return HandsFree.add(song, toPlaylistNamed: name)
    }
    siriLog.notice("add: \(String(describing: result), privacy: .public)")
    let code: INAddMediaIntentResponseCode
    switch result {
    case .added, .alreadyThere: code = .success
    case .noSong, .failed: code = .failure
    }
    completion(INAddMediaIntentResponse(code: code, userActivity: nil))
  }

  /// The playlist a destination names; nil for the library.
  private func playlistName(_ destination: INMediaDestination) -> String? {
    switch destination {
    case .playlist(let name): return Names.clean(name)
    default: return nil
    }
  }
}

func runOnMain<T: Sendable>(_ body: @MainActor () -> T) -> T {
  if Thread.isMainThread { return MainActor.assumeIsolated(body) }
  return DispatchQueue.main.sync { MainActor.assumeIsolated(body) }
}
