import Foundation
import SynqAudio

/// One queue entry, as JavaScript's queue model has it (`queue-model.ts`).
/// `key` is the native track id; its leading digits are the song id.
struct QueueEntry: Equatable {
  var key: String
  var songId: Int
  var queued: Bool
}

/// The queue with what JavaScript keeps beside it: the entries in native's
/// order, the current one, the unshuffled order while shuffled, the source,
/// and the shuffle setting.
struct QueueState {
  var entries: [QueueEntry]
  var index: Int
  var original: [String]?
  var source: [String: Any]?
  var shuffle: Bool
}

/// Playback started from CarPlay, without JavaScript. Plays through the
/// shared engine (`PlaybackHub`) and keeps the player session JavaScript
/// restores (`synq.player.session`, `persistence.ts`) up to date, so the app
/// opens on what the car was playing. While JavaScript runs, every change is
/// also sent to it (`session`, `library`), and it takes the queue over.
@MainActor
final class CarPlayPlayer {
  static let shared = CarPlayPlayer()

  /// Set while JavaScript listens (`SynqCarPlayModule`); it saves the session then.
  var javaScriptAttached = false
  /// Sends an event to JavaScript, while a module is loaded.
  var emit: ((String, [String: Any]) -> Void)?
  /// Called after anything CarPlay shows may have changed.
  var onChange: (() -> Void)?

  private var observer: UUID?
  private var keyCount = 0

  private var engine: AudioEngine { PlaybackHub.shared.engine }

  private init() {}

  func start() {
    guard observer == nil else { return }
    observer = PlaybackHub.shared.observe { [weak self] event in
      self?.handle(event)
    }
  }

  // MARK: - Reading

  var tracks: [Track] { engine.tracks }
  var currentIndex: Int? { engine.currentIndex }
  var repeatMode: RepeatMode { engine.snapshot().repeatMode }

  var currentSongId: Int? {
    engine.snapshot().trackId.flatMap(Self.songId(of:))
  }

  /// The shuffle setting: the queue's, as the session has it, or as CarPlay
  /// last published it while the engine still plays that queue.
  var shuffle: Bool {
    if let published = currentPublished() { return published.shuffle }
    return SessionStore.read()?["shuffle"] as? Bool ?? false
  }

  /// The queue CarPlay last published. While the engine plays it, it's the
  /// truth: JavaScript saves an older session until it takes the queue over,
  /// which a quick second tap would otherwise read.
  private var published: QueueState?
  /// Hands the published queue to JavaScript once taps settle (`publish`).
  private var pendingHandOff: Task<Void, Never>?

  private func currentPublished() -> QueueState? {
    guard let published, published.entries.map(\.key) == engine.tracks.map(\.id) else { return nil }
    return published
  }

  static func songId(of key: String) -> Int? {
    Int(key.prefix { $0.isASCIIDigit })
  }

  // MARK: - Commands

  /// Plays `songs` as the new queue, as `playSongs` does: from `startIndex`,
  /// shuffled when `shuffle` is true (a Shuffle row, from a random song), in
  /// order when false, and by the shuffle setting when nil.
  func play(_ songs: [LibrarySong], source: SongSource, startIndex: Int?, shuffle requested: Bool?) {
    guard !songs.isEmpty else { return }
    let shuffle = requested ?? self.shuffle
    let start = requested == true ? nil : min(max(startIndex ?? 0, 0), songs.count - 1)
    let entries = songs.map { QueueEntry(key: makeKey($0.id), songId: $0.id, queued: false) }
    let byKey = Dictionary(uniqueKeysWithValues: zip(entries.map(\.key), songs))

    var order = entries
    var original: [String]?
    if shuffle {
      var rest = entries.shuffled()
      if let start {
        rest.removeAll { $0.key == entries[start].key }
        rest.insert(entries[start], at: 0)
      }
      order = rest
      original = entries.map(\.key)
    }
    let index = shuffle ? 0 : start ?? 0
    // Published first, so the engine's state event already reads the new shuffle setting.
    publish(QueueState(entries: order, index: index, original: original, source: source.json, shuffle: shuffle))
    engine.setQueue(
      order.compactMap { entry in byKey[entry.key].map { track(for: $0, key: entry.key) } },
      startIndex: index,
      positionMs: 0,
      play: true
    )
    LibraryReader.recordPlayed(source, songId: start.map { songs[$0].id })
    emit?("library", [:])
    onChange?()
  }

  /// Shuffle on or off, as `toggleShuffle` does: the song playing carries on.
  func toggleShuffle() {
    guard let state = currentState() else {
      var stored = SessionStore.read() ?? [:]
      stored["shuffle"] = !(stored["shuffle"] as? Bool ?? false)
      SessionStore.write(stored)
      onChange?()
      return
    }
    let next = state.shuffle ? Self.unshuffled(state) : Self.shuffled(state)
    let tracksByKey = Dictionary(engine.tracks.map { ($0.id, $0) }, uniquingKeysWith: { first, _ in first })
    // Published first: the engine's state event would otherwise show the old
    // setting for a moment (the button flickering).
    publish(next, settle: true)
    engine.setQueue(next.entries.compactMap { tracksByKey[$0.key] }, startIndex: next.index)
    onChange?()
  }

  /// Off → all → one → off.
  func cycleRepeat() {
    let next: RepeatMode
    switch repeatMode {
    case .off: next = .all
    case .all: next = .one
    case .one: next = .off
    }
    engine.setRepeatMode(next)
    // JavaScript follows native's repeat mode from the state event.
    if !javaScriptAttached { saveSession() }
    onChange?()
  }

  func skip(to index: Int) {
    _ = engine.skip(to: index)
  }

  /// Likes or unlikes the song playing. Returns its new state, or nil when
  /// nothing could be written.
  func toggleLike() -> Bool? {
    guard let songId = currentSongId else { return nil }
    let liked = !LibraryReader.isLiked(songId: songId)
    guard LibraryReader.setLiked(songId: songId, liked) else { return nil }
    emit?("library", [:])
    return liked
  }

  /// Loads the last session, paused, when nothing is loaded and JavaScript
  /// isn't running (CarPlay launched the app), so the car's play button resumes it.
  func restoreIfIdle() {
    guard !javaScriptAttached, engine.tracks.isEmpty, let stored = SessionStore.read(),
      let songIds = stored["songIds"] as? [Int], !songIds.isEmpty
    else { return }
    let songs = LibraryReader.songs(ids: songIds)
    // Deleted songs make the stored indices meaningless; JavaScript sorts that out.
    guard songs.map(\.id) == songIds else { return }
    let index = min(max(stored["index"] as? Int ?? 0, 0), songs.count - 1)
    let entries = songs.map { song in (key: makeKey(song.id), song: song) }
    engine.setQueue(
      entries.map { track(for: $0.song, key: $0.key) },
      startIndex: index,
      positionMs: (stored["positionMs"] as? Double) ?? 0,
      play: false
    )
    if let repeatMode = (stored["repeat"] as? String).flatMap(RepeatMode.init(rawValue:)) {
      engine.setRepeatMode(repeatMode)
    }
  }

  /// Saves the position (CarPlay disconnecting).
  func saveIfDetached() {
    if !javaScriptAttached { saveSession() }
  }

  // MARK: - Session

  private func handle(_ event: EngineEvent) {
    guard case .state = event else { return }
    if !javaScriptAttached { saveSession() }
    onChange?()
  }

  /// The queue as native plays it, with what the session adds when it
  /// describes the same songs.
  private func currentState() -> QueueState? {
    if var published = currentPublished() {
      published.index = engine.currentIndex ?? 0
      return published
    }
    let keys = engine.tracks.map(\.id)
    guard !keys.isEmpty else { return nil }
    let songIds = keys.map { Self.songId(of: $0) ?? -1 }
    let stored = SessionStore.read()
    let matches = (stored?["songIds"] as? [Int]) == songIds
    let queued = Set(matches ? stored?["queued"] as? [Int] ?? [] : [])
    let entries = keys.enumerated().map { offset, key in
      QueueEntry(key: key, songId: songIds[offset], queued: queued.contains(offset))
    }
    let original = matches
      ? (stored?["original"] as? [Int])?.compactMap { $0 < keys.count ? keys[$0] : nil }
      : nil
    return QueueState(
      entries: entries,
      index: engine.currentIndex ?? 0,
      original: original,
      source: matches ? stored?["source"] as? [String: Any] : nil,
      shuffle: stored?["shuffle"] as? Bool ?? false
    )
  }

  private func saveSession() {
    guard let state = currentState() else { return }
    SessionStore.write(session(for: state))
  }

  /// Saves a new queue and hands it to JavaScript, which takes it over. With
  /// `settle`, the hand-off waits until taps pause: JavaScript rebuilds and
  /// resends the queue as it takes it over, and doing that per tap made quick
  /// taps lag and undo each other.
  private func publish(_ state: QueueState, settle: Bool = false) {
    published = state
    SessionStore.write(session(for: state))
    pendingHandOff?.cancel()
    pendingHandOff = nil
    guard settle else {
      handOff(state)
      return
    }
    pendingHandOff = Task { @MainActor [weak self] in
      try? await Task.sleep(nanoseconds: 400_000_000)
      guard !Task.isCancelled, let self else { return }
      self.pendingHandOff = nil
      // Gone if something else replaced the queue meanwhile.
      if let state = self.currentState(), self.currentPublished() != nil { self.handOff(state) }
    }
  }

  private func handOff(_ state: QueueState) {
    emit?("session", ["session": session(for: state), "keys": state.entries.map(\.key)])
  }

  /// `StoredSession` (`session.ts`).
  private func session(for state: QueueState) -> [String: Any] {
    let snapshot = engine.snapshot()
    let indexByKey = Dictionary(
      state.entries.enumerated().map { ($1.key, $0) },
      uniquingKeysWith: { first, _ in first }
    )
    let original: Any = state.original.map { keys in keys.compactMap { indexByKey[$0] } } ?? NSNull()
    let positionMs = snapshot.trackId == state.entries[safe: state.index]?.key ? snapshot.positionMs : 0
    return [
      "songIds": state.entries.map(\.songId),
      "queued": state.entries.enumerated().compactMap { $1.queued ? $0 : nil },
      "index": state.entries.isEmpty ? -1 : state.index,
      "positionMs": Int(positionMs.rounded()),
      "original": original,
      "source": state.source ?? NSNull(),
      "shuffle": state.shuffle,
      "repeat": snapshot.repeatMode.rawValue,
    ]
  }

  // MARK: - Tracks

  /// Never the same as a JavaScript key (`12.1a`): the colon keeps them apart.
  private func makeKey(_ songId: Int) -> String {
    keyCount += 1
    return "\(songId):c\(String(keyCount, radix: 36))"
  }

  private func track(for song: LibrarySong, key: String) -> Track {
    Track(
      id: key,
      url: song.fileURL,
      title: song.title,
      artist: song.artist,
      album: song.album,
      artworkURL: song.artworkURL(small: false),
      durationMs: song.durationMs > 0 ? song.durationMs : nil
    )
  }

  // MARK: - Shuffle (queue-model.ts)

  private static func runLength(_ entries: [QueueEntry], _ index: Int) -> Int {
    var length = 0
    while index + 1 + length < entries.count, entries[index + 1 + length].queued { length += 1 }
    return length
  }

  /// `shuffleQueue`: the current song stays first with its cued run behind
  /// it; everything else follows in random order, as part of the list.
  static func shuffled(_ state: QueueState) -> QueueState {
    let index = state.index
    guard index >= 0, index < state.entries.count else { return state }
    let run = Array(state.entries[index...(index + runLength(state.entries, index))])
    let inRun = Set(run.map(\.key))
    let rest = state.entries.filter { !inRun.contains($0.key) }
    let original = state.entries
      .filter { $0.key == run[0].key || !inRun.contains($0.key) }
      .map(\.key)
    let entries = run + rest.shuffled().map { QueueEntry(key: $0.key, songId: $0.songId, queued: false) }
    return QueueState(entries: entries, index: 0, original: original, source: state.source, shuffle: true)
  }

  /// `unshuffleQueue`: back to the unshuffled order, with the current song
  /// and its cued run where it was in that order.
  static func unshuffled(_ state: QueueState) -> QueueState {
    let index = state.index
    guard let original = state.original, index >= 0, index < state.entries.count else {
      var next = state
      next.original = nil
      next.shuffle = false
      return next
    }
    let byKey = Dictionary(state.entries.map { ($0.key, $0) }, uniquingKeysWith: { first, _ in first })
    let run = Array(state.entries[index...(index + runLength(state.entries, index))])
    let inRun = Set(run.map(\.key))
    let inOriginal = Set(original)
    let base = original.compactMap { key in inRun.contains(key) ? nil : byKey[key] }
    func isLeftover(_ entry: QueueEntry) -> Bool {
      !inRun.contains(entry.key) && !inOriginal.contains(entry.key)
    }
    let played = state.entries[..<index].filter(isLeftover)
    let toCome = state.entries[(index + 1)...].filter(isLeftover)
    let currentKey = state.entries[index].key
    var insertAt = 0
    if let position = original.firstIndex(of: currentKey) {
      insertAt = original[..<position].filter { byKey[$0] != nil && !inRun.contains($0) }.count
    } else {
      let basePosition = Dictionary(base.enumerated().map { ($1.key, $0) }, uniquingKeysWith: { first, _ in first })
      for i in stride(from: index - 1, through: 0, by: -1) {
        if let found = basePosition[state.entries[i].key] {
          insertAt = found + 1
          break
        }
      }
    }
    let entries = Array(base[..<insertAt]) + played + run + toCome + Array(base[insertAt...])
    return QueueState(
      entries: entries,
      index: insertAt + played.count,
      original: nil,
      source: state.source,
      shuffle: false
    )
  }
}

extension Character {
  fileprivate var isASCIIDigit: Bool { ("0"..."9").contains(self) }
}

extension Array {
  subscript(safe index: Int) -> Element? {
    indices.contains(index) ? self[index] : nil
  }
}

/// The kv store JavaScript keeps small values in (`~/lib/kv`: expo-sqlite's
/// `SQLiteStorage("preferences.db")`, one `storage` table).
enum SessionStore {
  static let key = "synq.player.session"

  private static var url: URL {
    documentsURL.appendingPathComponent("SQLite/preferences.db")
  }

  static func read() -> [String: Any]? {
    guard let db = Database(url: url, readOnly: true),
      let raw = try? db.rows("SELECT value FROM storage WHERE key = ?1", [key], map: { $0.text(0) }).first,
      let data = raw?.data(using: .utf8)
    else { return nil }
    return (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
  }

  static func write(_ session: [String: Any]) {
    guard let db = Database(url: url, readOnly: false),
      let data = try? JSONSerialization.data(withJSONObject: session),
      let json = String(data: data, encoding: .utf8)
    else { return }
    try? db.run(
      "INSERT INTO storage (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      [key, json]
    )
  }
}
