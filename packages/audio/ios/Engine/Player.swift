import AVFoundation
import Foundation

/// One file in the player: the current item or the one after it.
@MainActor
final class PlayerItem {
  enum Status {
    case unknown
    case readyToPlay
    case failed
  }

  let id: ItemID
  let url: URL
  fileprivate(set) var status: Status = .unknown
  fileprivate(set) var error: String?
  /// Known once ready.
  fileprivate(set) var durationMs: Double?
  /// Applied while it plays; nil is flat. Changes apply at once.
  var equalizer: Equalizer? {
    didSet {
      if equalizer != oldValue { player?.equalizerChanged(self) }
    }
  }

  var onStatus: (@MainActor (PlayerItem) -> Void)?
  /// It played to its end and the player moved on.
  var onEnd: (@MainActor (PlayerItem) -> Void)?
  var onFailure: (@MainActor (PlayerItem, String?) -> Void)?

  fileprivate weak var player: Player?

  fileprivate init(id: ItemID, url: URL, equalizer: Equalizer?) {
    self.id = id
    self.url = url
    self.equalizer = equalizer
  }
}

/// A queue player for the current item and the next one, on `Renderer`: the
/// next item starts exactly where the current one ends, or overlaps it by
/// `crossfadeMs` with the two faded into each other. Its surface follows
/// `AVQueuePlayer`, which it replaced, since that couldn't join tracks
/// without a gap. Main thread only.
@MainActor
final class Player {
  enum TimeControlStatus {
    case paused
    case waitingToPlay
    case playing
  }

  private let renderer: Renderer
  private var nextID: ItemID = 1
  private var queue: [PlayerItem] = []
  private var wantsToPlay = false
  /// Advances heard from the renderer; sent with every sync.
  private var epoch: UInt64 = 0
  private var seekGeneration: UInt64 = 0
  private var seekCompletions: [UInt64: @MainActor () -> Void] = [:]

  /// How long the current item and the next overlap, faded; 0 is gapless.
  var crossfadeMs: Double = 0 {
    didSet {
      if crossfadeMs != oldValue { sync() }
    }
  }

  var onTimeControlStatusChange: (@MainActor () -> Void)?
  var onCurrentItemChange: (@MainActor () -> Void)?
  var onEngineFailure: (@MainActor (String) -> Void)?

  init(options: Renderer.Options = Renderer.Options()) {
    renderer = Renderer(options: options)
    renderer.onEvent = { @Sendable [weak self] event in
      dispatchToMain { [weak self] in self?.handle(event) }
    }
  }

  // MARK: - Items

  func makeItem(url: URL, equalizer: Equalizer?) -> PlayerItem {
    let item = PlayerItem(id: nextID, url: url, equalizer: equalizer)
    nextID &+= 1
    return item
  }

  func items() -> [PlayerItem] { queue }

  var currentItem: PlayerItem? { queue.first }

  /// Adds `item` after `after`, or at the end.
  func insert(_ item: PlayerItem, after: PlayerItem?) {
    item.player = self
    if let after, let index = queue.firstIndex(where: { $0 === after }) {
      queue.insert(item, at: index + 1)
    } else {
      queue.append(item)
    }
    let renderer = renderer
    let (id, url, equalizer) = (item.id, item.url, item.equalizer)
    renderer.queue.async { renderer.open(id, url: url, equalizer: equalizer) }
    syncAfterChange(previousCurrent: queue.count == 1 ? nil : queue.first)
  }

  func remove(_ item: PlayerItem) {
    guard let index = queue.firstIndex(where: { $0 === item }) else { return }
    let previous = currentItem
    queue.remove(at: index)
    close(item)
    syncAfterChange(previousCurrent: previous)
  }

  func removeAllItems() {
    let removed = queue
    queue.removeAll()
    removed.forEach(close)
    syncAfterChange(previousCurrent: removed.first)
  }

  /// Drops the current item and plays the next one now.
  func advanceToNextItem() {
    guard let current = currentItem else { return }
    remove(current)
  }

  private func close(_ item: PlayerItem) {
    let renderer = renderer
    let id = item.id
    renderer.queue.async { renderer.close(id) }
  }

  private func syncAfterChange(previousCurrent: PlayerItem?) {
    sync()
    if currentItem !== previousCurrent { notifyCurrentItemChange() }
  }

  // Like KVO on AVQueuePlayer, these arrive on a later turn of the run loop,
  // never from inside the call that caused them.
  private func notifyCurrentItemChange() {
    dispatchToMain { [weak self] in self?.onCurrentItemChange?() }
  }

  private func notifyTimeControlStatusChange() {
    dispatchToMain { [weak self] in self?.onTimeControlStatusChange?() }
  }

  private func sync() {
    let renderer = renderer
    let (current, next, crossfade, epoch) = (queue.first?.id, queue.dropFirst().first?.id, crossfadeMs, epoch)
    renderer.queue.async {
      renderer.sync(current: current, next: next, crossfadeMs: crossfade, epoch: epoch)
    }
  }

  // MARK: - Transport

  var timeControlStatus: TimeControlStatus {
    guard wantsToPlay else { return .paused }
    return currentItem?.status == .readyToPlay ? .playing : .waitingToPlay
  }

  func play() {
    guard !wantsToPlay else { return }
    wantsToPlay = true
    let renderer = renderer
    renderer.queue.async { renderer.setPlaying(true) }
    notifyTimeControlStatusChange()
  }

  func pause() {
    guard wantsToPlay else { return }
    wantsToPlay = false
    let renderer = renderer
    renderer.queue.async { renderer.setPlaying(false) }
    notifyTimeControlStatusChange()
  }

  /// The current item's position, in milliseconds.
  func currentTimeMs() -> Double {
    guard let id = currentItem?.id else { return 0 }
    let renderer = renderer
    return renderer.queue.sync { renderer.positionMs(id) }
  }

  /// Seeks the current item; `completion` runs once audio from there is queued.
  func seek(toMs ms: Double, completion: @escaping @MainActor () -> Void) {
    guard let id = currentItem?.id else { return }
    seekGeneration &+= 1
    let generation = seekGeneration
    seekCompletions[generation] = completion
    let renderer = renderer
    renderer.queue.async { renderer.seek(id, toMs: ms, generation: generation) }
  }

  fileprivate func equalizerChanged(_ item: PlayerItem) {
    let renderer = renderer
    let (id, equalizer) = (item.id, item.equalizer)
    renderer.queue.async { renderer.setEqualizer(id, equalizer) }
  }

  func tearDown() {
    let renderer = renderer
    renderer.queue.sync { renderer.stopAll() }
    queue.removeAll()
  }

  // MARK: - Tests

  /// Renders output offline (`Renderer.Options.offline`), left channel. Spins
  /// the main run loop between slices so events are delivered.
  func renderOffline(seconds: Double) -> [Float] {
    let total = Int(seconds * renderer.format.sampleRate)
    var samples: [Float] = []
    let slice = 4096
    while samples.count < total {
      samples += renderer.renderOffline(min(slice, total - samples.count))
      RunLoop.main.run(until: Date())
    }
    return samples
  }

  var sampleRate: Double { renderer.format.sampleRate }

  func simulateConfigurationChange() {
    let renderer = renderer
    renderer.queue.async { renderer.simulateConfigurationChange() }
  }

  // MARK: - Events

  private func handle(_ event: Renderer.Event) {
    switch event {
    case .ready(let id, let durationMs):
      guard let item = queue.first(where: { $0.id == id }) else { return }
      item.durationMs = durationMs
      item.status = .readyToPlay
      item.onStatus?(item)
      if item === currentItem { notifyTimeControlStatusChange() }
    case .loadFailed(let id, let message):
      guard let item = queue.first(where: { $0.id == id }) else { return }
      item.status = .failed
      item.error = message
      item.onStatus?(item)
    case .playbackFailed(let id, let message):
      guard let item = queue.first(where: { $0.id == id }) else { return }
      item.onFailure?(item, message)
    case .advanced(let from, let to, let epoch):
      self.epoch = epoch
      guard let ended = currentItem, ended.id == from else {
        // The queue changed here before this arrived: tell the renderer again.
        sync()
        return
      }
      queue.removeFirst()
      close(ended)
      if let to, currentItem?.id != to {
        // Shouldn't happen: the renderer moved to an item that isn't next.
        sync()
      }
      notifyCurrentItemChange()
      ended.onEnd?(ended)
    case .seeked(_, let generation):
      seekCompletions.removeValue(forKey: generation)?()
    case .engineFailed(let message):
      wantsToPlay = false
      notifyTimeControlStatusChange()
      onEngineFailure?(message)
    }
  }
}
