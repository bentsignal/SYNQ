import Foundation

/// The player's stored session (`apps/mobile/src/features/player/session.ts`,
/// `StoredSession`), which JavaScript keeps in the kv store
/// (`Documents/SQLite/preferences.db`, key `synq.player.session`). Siri reads
/// it to resume, and hands JavaScript one in the same shape for what it plays.
struct PlayerSession {
  var songIds: [Int]
  var queued: [Int] = []
  var index: Int
  var positionMs: Double = 0
  var original: [Int]?
  var source: [String: Any]?
  var shuffle: Bool
  var repeatMode: String

  /// The session `json` describes, checked field by field.
  static func decoded(_ json: [String: Any]) -> PlayerSession {
    let songIds = Self.indices(json["songIds"])
    let index = json["index"] as? Int ?? -1
    return PlayerSession(
      songIds: songIds,
      queued: Self.indices(json["queued"]),
      index: songIds.isEmpty ? -1 : min(max(index, 0), songIds.count - 1),
      positionMs: max(json["positionMs"] as? Double ?? 0, 0),
      original: json["original"] is [Any] ? Self.indices(json["original"]).filter { $0 < songIds.count } : nil,
      source: json["source"] as? [String: Any],
      shuffle: json["shuffle"] as? Bool ?? false,
      repeatMode: (json["repeat"] as? String).flatMap { ["all", "one"].contains($0) ? $0 : nil } ?? "off"
    )
  }

  private static func indices(_ value: Any?) -> [Int] {
    (value as? [Any] ?? []).compactMap { $0 as? Int }.filter { $0 >= 0 }
  }

  /// Only the songs that still exist, as `queueFromSession` keeps them: the
  /// current entry is the stored one, else the next that exists, else the last.
  func keeping(_ exists: (Int) -> Bool) -> PlayerSession? {
    let kept = songIds.indices.filter { exists(songIds[$0]) }
    guard let last = kept.last else { return nil }
    let current = kept.first { $0 >= index } ?? last
    var newIndex: [Int: Int] = [:]
    for (position, old) in kept.enumerated() { newIndex[old] = position }
    var result = self
    result.songIds = kept.map { songIds[$0] }
    result.queued = queued.compactMap { newIndex[$0] }
    result.index = newIndex[current] ?? 0
    result.original = original?.compactMap { newIndex[$0] }
    result.positionMs = current == index ? positionMs : 0
    return result
  }

  /// A new queue of `songIds` starting at `start` (nil: anywhere, shuffled),
  /// as `buildQueue` makes one: shuffled, the start song first and the rest
  /// in random order, with `original` keeping the unshuffled order.
  static func playing(
    _ songIds: [Int],
    start: Int?,
    shuffle: Bool,
    source: [String: Any],
    repeatMode: String
  ) -> PlayerSession {
    guard shuffle, !songIds.isEmpty else {
      return PlayerSession(
        songIds: songIds, index: min(start ?? 0, max(songIds.count - 1, 0)), original: nil,
        source: source, shuffle: shuffle, repeatMode: repeatMode)
    }
    let first = start ?? Int.random(in: 0..<songIds.count)
    let order = [first] + songIds.indices.filter { $0 != first }.shuffled()
    var position: [Int: Int] = [:]
    for (queueIndex, listIndex) in order.enumerated() { position[listIndex] = queueIndex }
    return PlayerSession(
      songIds: order.map { songIds[$0] },
      index: 0,
      original: songIds.indices.map { position[$0] ?? 0 },
      source: source,
      shuffle: true,
      repeatMode: repeatMode
    )
  }

  /// The queue a request plays: `selection` once `shuffled(_:)` has settled
  /// it, from the stored session to resume, or a new one of `songIds` (what a
  /// selection holds, in its own order). Only songs that still exist; nil when
  /// that leaves nothing to play.
  static func requested(
    _ selection: MediaSelection,
    shuffle: Bool?,
    repeatMode: String?,
    stored: PlayerSession?,
    songIds: (MediaSelection) -> [Int],
    exists: (Int) -> Bool
  ) -> PlayerSession? {
    let repeatMode = repeatMode ?? stored?.repeatMode ?? "off"
    func fresh(_ selection: MediaSelection, start: Int? = nil, shuffle: Bool) -> PlayerSession? {
      let ids = songIds(selection).filter(exists)
      guard !ids.isEmpty else { return nil }
      return playing(
        ids, start: start.flatMap { ids.firstIndex(of: $0) }, shuffle: shuffle,
        source: selection.source, repeatMode: repeatMode)
    }
    switch selection {
    case .resume:
      // The stored session, else the library.
      guard var resumed = stored?.keeping(exists) else {
        return fresh(.library(songId: nil), shuffle: true)
      }
      resumed.repeatMode = repeatMode
      return resumed
    case .library(nil):
      return fresh(selection, shuffle: shuffle ?? true)
    case .library(let songId):
      return fresh(selection, start: songId, shuffle: shuffle ?? stored?.shuffle ?? false)
    case .liked, .playlist, .album, .artist:
      return fresh(selection, shuffle: shuffle ?? false)
    }
  }

  var json: [String: Any] {
    [
      "songIds": songIds,
      "queued": queued,
      "index": index,
      "positionMs": positionMs,
      "original": original as Any? ?? NSNull(),
      "source": source as Any? ?? NSNull(),
      "shuffle": shuffle,
      "repeat": repeatMode,
    ]
  }
}
