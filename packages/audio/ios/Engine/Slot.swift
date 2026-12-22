import Foundation

/// One `PlayerItem` in the player, and the queue entry it plays. The engine
/// keeps at most two: the current item and the preloaded one after it.
@MainActor
final class Slot {
  let key: EntryKey
  let item: PlayerItem
  /// Setting a track with a different equalizer applies it at once.
  var track: Track {
    didSet {
      if track.equalizer != oldValue.equalizer { item.equalizer = track.equalizer }
    }
  }

  init(key: EntryKey, track: Track, player: Player) {
    self.key = key
    self.track = track
    item = player.makeItem(url: track.url, equalizer: track.equalizer)
  }

  var durationMs: Double {
    if let duration = item.durationMs, duration > 0 { return duration }
    return track.durationMs ?? 0
  }

  /// Handlers run on the main thread, after the player call that caused them.
  func observe(
    status: @escaping @MainActor (Slot) -> Void,
    end: @escaping @MainActor (Slot) -> Void,
    failure: @escaping @MainActor (Slot, String?) -> Void
  ) {
    item.onStatus = { [weak self] _ in if let self { status(self) } }
    item.onEnd = { [weak self] _ in if let self { end(self) } }
    item.onFailure = { [weak self] _, message in if let self { failure(self, message) } }
  }

  func invalidate() {
    item.onStatus = nil
    item.onEnd = nil
    item.onFailure = nil
  }
}
