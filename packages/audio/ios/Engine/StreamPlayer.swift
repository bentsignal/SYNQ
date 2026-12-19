import Foundation

/// What a stream player tells the engine, on the main actor.
public enum StreamPlayerEvent: Sendable, Equatable {
  /// Playing, paused, or loading changed.
  case changed
  /// It moved on by itself to the entry at this index of its run.
  case advanced(index: Int)
  /// It played the last entry of its run to the end.
  case ended
  /// The entry at this index of its run can't play.
  case failed(index: Int, message: String)
}

/// Plays the songs the engine can't play from a file (Apple Music, through
/// MusicKit; the app provides it), one run of consecutive queue entries at a
/// time. The engine owns the queue: it hands the player a run, follows its
/// events, and takes over again after it.
@MainActor
public protocol StreamPlayer: AnyObject {
  var onEvent: (@MainActor (StreamPlayerEvent) -> Void)? { get set }
  /// Replaces what it plays with the run `ids`, from `index`, at `positionMs`.
  func load(_ ids: [String], index: Int, positionMs: Double, play: Bool)
  /// Goes to `index` of the run, from its start.
  func skip(to index: Int, play: Bool)
  /// The run becomes the current entry followed by `ids`; the current entry
  /// keeps playing and is index 0 from now on.
  func replaceUpcoming(_ ids: [String])
  func play()
  func pause()
  /// Stops and forgets the run; the engine plays a file next.
  func stop()
  func seek(toMs: Double)
  var repeatsOne: Bool { get set }
  var isPlaying: Bool { get }
  /// Playback is wanted but hasn't started (loading or buffering).
  var isLoading: Bool { get }
  var positionMs: Double { get }
  /// Of the current entry; 0 until it's known.
  var durationMs: Double { get }
}
