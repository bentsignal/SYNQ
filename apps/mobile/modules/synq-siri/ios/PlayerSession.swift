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

  static func stored() -> PlayerSession? {
    let path = Library.documents.appendingPathComponent("SQLite/preferences.db").path
    guard let db = SQLiteReader(path: path) else { return nil }
    var raw: String?
    db.each("SELECT value FROM storage WHERE key = ?", ["synq.player.session"]) { raw = $0.text(0) }
    guard let data = raw?.data(using: .utf8),
      let json = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
    else { return nil }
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
