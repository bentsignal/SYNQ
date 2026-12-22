import AVFoundation
import Foundation

/// Identifies an item between `Player` (main thread) and `Renderer`.
typealias ItemID = UInt64

/// The audio side of `Player`: an `AVAudioEngine` with a few decks (a player
/// node and its equalizer each), fed decoded audio a second or two ahead. The
/// decks mix into a peak limiter, so anything pushed past full scale (a
/// boosted preamp, two loud tracks overlapping in a crossfade) is turned down
/// for a moment instead of clipping.
///
/// Each item plays on a deck of its own. The next one starts on another deck
/// at an exact sample time on the engine's clock: where the current one ends
/// (gapless), or that much earlier with the two faded into each other
/// (crossfade). The fades are written into the decoded audio, so they are
/// sample-accurate too.
///
/// Everything runs on `queue`. Events go to `onEvent`, also on `queue`.
final class Renderer: @unchecked Sendable {
  struct Options: Sendable {
    /// Renders on demand with `renderOffline` instead of to the output (tests).
    var offline = false
    /// Silences the output (tests on a shared machine).
    var muted = false
    /// The output device by unique ID, on macOS (tests, when the default
    /// output is an external interface that's asleep).
    var outputDeviceUID: String?
  }

  enum Event: Sendable {
    case ready(ItemID, durationMs: Double)
    case loadFailed(ItemID, message: String)
    case playbackFailed(ItemID, message: String)
    /// The current item finished and `to` (if any) took over. `epoch` counts
    /// these, so `sync` calls made before it can be told apart.
    case advanced(from: ItemID, to: ItemID?, epoch: UInt64)
    case seeked(ItemID, generation: UInt64)
    case engineFailed(message: String)
  }

  static let firstBufferFrames: AVAudioFrameCount = 1024
  static let bufferFrames: AVAudioFrameCount = 8192
  static let lookaheadSeconds = 1.5
  static let deckCount = 3
  static let rampSeconds = 0.008

  let queue = DispatchQueue(label: "com.directedbyshawn.synq.audio.renderer", qos: .userInteractive)
  let format: AVAudioFormat
  var onEvent: (@Sendable (Event) -> Void)?

  private let engine = AVAudioEngine()
  private let decksMixer = AVAudioMixerNode()
  private let limiter = Limiter.make()
  private let options: Options
  private var decks: [Deck] = []
  private var voices: [ItemID: Voice] = [:]
  private var currentID: ItemID?
  private var nextID: ItemID?
  private var crossfadeMs: Double = 0
  /// Items that finished being current but are still fading out.
  private var fading: [ItemID] = []
  private var playing = false
  private var epoch: UInt64 = 0
  private var armRetryPending = false
  private var configurationObserver: NSObjectProtocol?

  private var lookaheadFrames: AVAudioFramePosition {
    AVAudioFramePosition(format.sampleRate * Self.lookaheadSeconds)
  }

  init(options: Options) {
    self.options = options
    // The engine runs at the output's rate, so the mixer never resamples.
    let outputRate = options.offline ? 0 : engine.outputNode.outputFormat(forBus: 0).sampleRate
    format = AVAudioFormat(standardFormatWithSampleRate: outputRate > 0 ? outputRate : 48_000, channels: 2)!
    engine.attach(decksMixer)
    engine.attach(limiter)
    for index in 0..<Self.deckCount {
      let deck = Deck()
      engine.attach(deck.node)
      engine.attach(deck.equalizer)
      engine.connect(deck.node, to: deck.equalizer, format: format)
      engine.connect(deck.equalizer, to: decksMixer, fromBus: 0, toBus: AVAudioNodeBus(index), format: format)
      decks.append(deck)
    }
    engine.connect(decksMixer, to: limiter, format: format)
    engine.connect(limiter, to: engine.mainMixerNode, format: format)
    if options.offline {
      try? engine.enableManualRenderingMode(.offline, format: format, maximumFrameCount: 4096)
    }
    if options.muted { engine.mainMixerNode.outputVolume = 0 }
    #if os(macOS)
    if let uid = options.outputDeviceUID, !options.offline { Self.useOutputDevice(uid, on: engine) }
    #endif
    configurationObserver = NotificationCenter.default.addObserver(
      forName: .AVAudioEngineConfigurationChange, object: engine, queue: nil
    ) { @Sendable [weak self] _ in
      self?.queue.async { self?.configurationChanged() }
    }
  }

  deinit {
    if let configurationObserver { NotificationCenter.default.removeObserver(configurationObserver) }
  }

  // MARK: - Commands (on `queue`)

  /// Opens an item's file; `ready` or `loadFailed` follows.
  func open(_ id: ItemID, url: URL, equalizer: Equalizer?) {
    let voice = Voice(id: id, url: url)
    voice.equalizer = equalizer
    voices[id] = voice
    do {
      voice.decoder = try Decoder(url: url, format: format)
      emit(.ready(id, durationMs: voice.decoder!.durationMs))
      if id == currentID, voice.deck == nil {
        let position = voice.resumePosition ?? 0
        voice.resumePosition = nil
        start(voice, at: position)
      }
      if id == nextID { prepareHandoff() }
    } catch {
      voice.failed = true
      emit(.loadFailed(id, message: error.localizedDescription))
    }
  }

  /// Forgets an item. One still fading out finishes first.
  func close(_ id: ItemID) {
    if fading.contains(id) {
      voices[id]?.closeWhenDone = true
      return
    }
    guard let voice = voices.removeValue(forKey: id) else { return }
    unbind(voice)
  }

  /// What should play now and next. Ignored when the renderer has advanced
  /// since `epoch` (the caller syncs again once it hears about it).
  func sync(current: ItemID?, next: ItemID?, crossfadeMs: Double, epoch: UInt64) {
    guard epoch == self.epoch else { return }
    if current != currentID {
      let previousNext = nextID.flatMap { voices[$0] }
      for id in fading { if let voice = voices[id] { finishFading(voice) } }
      if let old = currentID.flatMap({ voices[$0] }) { unbind(old) }
      if let previousNext, previousNext.id != current { unbind(previousNext) }
      clearLimiter()
      currentID = current
      nextID = next
      self.crossfadeMs = crossfadeMs
      if let voice = current.flatMap({ voices[$0] }) {
        let position = voice.resumePosition ?? 0
        voice.resumePosition = nil
        if voice.deck == nil || !voice.isStarted {
          unbind(voice)
          start(voice, at: position)
        }
        if playing { voice.deck?.node.play() }
      }
      prepareHandoff()
      return
    }
    if next != nextID || crossfadeMs != self.crossfadeMs {
      if let old = nextID.flatMap({ voices[$0] }), !old.isStarted { unbind(old) }
      nextID = next
      self.crossfadeMs = crossfadeMs
      prepareHandoff()
    }
  }

  /// Pausing keeps where the current item is; playing queues it again from
  /// there, so it resumes even if the system stopped the engine meanwhile (a
  /// call, a new output). A fade still going is cut short by a pause.
  func setPlaying(_ value: Bool) {
    guard value != playing else { return }
    playing = value
    if value {
      resumeCurrent()
    } else {
      // A next item waiting to come in starts again on resume, at a new time.
      if let next = nextID.flatMap({ voices[$0] }), !next.isStarted { unbind(next) }
      for id in fading { if let voice = voices[id] { finishFading(voice) } }
      if let voice = currentID.flatMap({ voices[$0] }), voice.deck != nil {
        voice.pausedPosition = position(of: voice)
        voice.deck?.node.pause()
      }
      if !options.offline { engine.pause() }
      clearLimiter()
    }
  }

  /// Starts the engine and queues the current item again from where it was.
  private func resumeCurrent() {
    do {
      if !engine.isRunning { try engine.start() }
    } catch {
      playing = false
      emit(.engineFailed(message: error.localizedDescription))
      return
    }
    if let voice = currentID.flatMap({ voices[$0] }), voice.decoder != nil {
      let position = voice.pausedPosition ?? voice.resumePosition ?? 0
      voice.pausedPosition = nil
      voice.resumePosition = nil
      unbind(voice)
      start(voice, at: position, keepFadeIn: true)
    }
    prepareHandoff()
  }

  /// Moves the current item to `ms`; `seeked` follows.
  func seek(_ id: ItemID, toMs ms: Double, generation: UInt64) {
    defer { emit(.seeked(id, generation: generation)) }
    guard let voice = voices[id], id == currentID else { return }
    let frame = AVAudioFramePosition(ms / 1000 * format.sampleRate)
    for fadingID in fading { if let fadingVoice = voices[fadingID] { finishFading(fadingVoice) } }
    if let next = nextID.flatMap({ voices[$0] }), !next.isStarted { unbind(next) }
    guard voice.decoder != nil else {
      voice.resumePosition = frame
      return
    }
    unbind(voice)
    clearLimiter()
    start(voice, at: frame)
    prepareHandoff()
  }

  func setEqualizer(_ id: ItemID, _ equalizer: Equalizer?) {
    guard let voice = voices[id] else { return }
    voice.equalizer = equalizer
    voice.deck?.equalizer.apply(equalizer, sampleRate: format.sampleRate)
  }

  /// Where an item is, in milliseconds.
  func positionMs(_ id: ItemID) -> Double {
    guard let voice = voices[id] else { return 0 }
    return Double(position(of: voice)) / format.sampleRate * 1000
  }

  /// Stops everything (teardown).
  func stopAll() {
    for voice in voices.values { unbind(voice) }
    voices.removeAll()
    fading.removeAll()
    currentID = nil
    nextID = nil
    playing = false
    engine.stop()
  }

  // MARK: - Tests

  /// What the engine does when the output changes, without changing it.
  func simulateConfigurationChange() {
    configurationChanged()
  }

  // MARK: - Offline rendering

  /// Renders `frames` of output when `offline`, returning the left channel.
  /// Call off `queue`; it waits for the renderer between slices.
  func renderOffline(_ frames: Int) -> [Float] {
    guard options.offline else { return [] }
    let slice = 1024
    let buffer = AVAudioPCMBuffer(pcmFormat: engine.manualRenderingFormat, frameCapacity: AVAudioFrameCount(slice))!
    var samples: [Float] = []
    samples.reserveCapacity(frames)
    var left = frames
    while left > 0 {
      queue.sync {}
      let count = min(slice, left)
      guard engine.isRunning, (try? engine.renderOffline(AVAudioFrameCount(count), to: buffer)) == .success else {
        samples.append(contentsOf: [Float](repeating: 0, count: count))
        left -= count
        continue
      }
      samples.append(contentsOf: UnsafeBufferPointer(start: buffer.floatChannelData![0], count: Int(buffer.frameLength)))
      left -= count
    }
    queue.sync {}
    return samples
  }

  // MARK: - Scheduling

  /// Puts `voice` on a free deck from `frame`, and schedules its first audio.
  /// A fade-in is kept only when `keepFadeIn` (queuing again in place).
  private func start(_ voice: Voice, at frame: AVAudioFramePosition, keepFadeIn: Bool = false) {
    guard let decoder = voice.decoder, let deck = freeDeck() else { return }
    decoder.seek(to: frame)
    bind(voice, to: deck)
    if !keepFadeIn { voice.fadeIn = 0 }
    // Starting mid-track (a resume or a seek) ramps up over a few
    // milliseconds instead of clicking in.
    voice.rampIn = decoder.position > 0 ? AVAudioFramePosition(format.sampleRate * Self.rampSeconds) : 0
    voice.startOffset = decoder.position
    voice.consumedThrough = decoder.position
    voice.started = true
    voice.pausedPosition = playing ? nil : voice.startOffset
    refill(voice)
    if playing { deck.node.play() }
  }

  private func bind(_ voice: Voice, to deck: Deck) {
    voice.deck = deck
    deck.voice = voice.id
    voice.generation &+= 1
    voice.inFlightFrames = 0
    voice.buffersScheduled = 0
    voice.ended = false
    voice.started = false
    deck.equalizer.apply(voice.equalizer, sampleRate: format.sampleRate)
  }

  /// Takes `voice` off its deck, dropping what it had scheduled.
  private func unbind(_ voice: Voice) {
    voice.generation &+= 1
    if let deck = voice.deck {
      deck.node.stop()
      deck.voice = nil
    }
    voice.deck = nil
    voice.started = false
    voice.inFlightFrames = 0
    voice.ended = false
  }

  /// Drops the moment of audio the limiter holds, when what was playing is
  /// cut off (a pause, seek, or skip), so none of it is heard afterwards.
  private func clearLimiter() {
    limiter.reset()
  }

  private func freeDeck() -> Deck? {
    if let deck = decks.first(where: { $0.voice == nil }) { return deck }
    // Every deck busy: the oldest fade gives way.
    if let id = fading.first, let voice = voices[id] {
      finishFading(voice)
      return decks.first(where: { $0.voice == nil })
    }
    return nil
  }

  /// Schedules decoded audio until `lookaheadFrames` are queued on the deck.
  private func refill(_ voice: Voice) {
    guard let deck = voice.deck, let decoder = voice.decoder else { return }
    do {
      while !voice.ended, voice.inFlightFrames < lookaheadFrames {
        let size = voice.buffersScheduled == 0 ? Self.firstBufferFrames : Self.bufferFrames
        guard let buffer = try decoder.read(size) else {
          voice.ended = true
          break
        }
        let first = decoder.position - AVAudioFramePosition(buffer.frameLength)
        applyFades(buffer, from: first, voice: voice)
        schedule(buffer, voice: voice, on: deck)
        if decoder.isFinished {
          voice.ended = true
          break
        }
      }
    } catch {
      voice.ended = true
      emit(.playbackFailed(voice.id, message: error.localizedDescription))
    }
    if voice.ended, voice.inFlightFrames <= 0 {
      // Nothing queued (started at its very end), so no callback will say
      // it finished: say so now, on a later turn.
      let (id, generation) = (voice.id, voice.generation)
      queue.async { [weak self] in
        guard let self, let voice = self.voices[id], voice.generation == generation, voice.deck != nil else { return }
        self.finished(voice)
      }
      return
    }
    if voice.id == currentID { prepareHandoff() }
  }

  private func schedule(_ buffer: AVAudioPCMBuffer, voice: Voice, on deck: Deck) {
    let id = voice.id
    let generation = voice.generation
    let frames = AVAudioFramePosition(buffer.frameLength)
    let isFirst = voice.buffersScheduled == 0
    voice.inFlightFrames += frames
    voice.buffersScheduled += 1
    deck.node.scheduleBuffer(buffer, completionCallbackType: .dataConsumed) { @Sendable [weak self] _ in
      self?.queue.async { self?.consumed(id, generation: generation, frames: frames, isFirst: isFirst) }
    }
  }

  private func consumed(_ id: ItemID, generation: UInt64, frames: AVAudioFramePosition, isFirst: Bool) {
    guard let voice = voices[id], voice.generation == generation else { return }
    voice.inFlightFrames -= frames
    voice.consumedThrough += frames
    if isFirst, !voice.started {
      voice.started = true
      if id == nextID { advance() }
    }
    if voice.ended, voice.inFlightFrames <= 0 {
      finished(voice)
    } else {
      // Also retries starting the next item, if the clock wasn't readable before.
      refill(voice)
    }
  }

  /// `voice` played its last sample.
  private func finished(_ voice: Voice) {
    if let index = fading.firstIndex(of: voice.id) {
      fading.remove(at: index)
      unbind(voice)
      if voice.closeWhenDone { voices.removeValue(forKey: voice.id) }
      return
    }
    guard voice.id == currentID else { return }
    if let next = nextID.flatMap({ voices[$0] }), next.deck != nil, !next.isStarted {
      // Already set to start right where this ended.
      return
    }
    unbind(voice)
    voice.resumePosition = nil
    let next = nextID.flatMap { voices[$0] }.flatMap { $0.failed ? nil : $0 }
    let from = voice.id
    currentID = next?.id
    nextID = nil
    epoch &+= 1
    if let next {
      // Not ready in time (still opening): it starts as soon as it can.
      if next.decoder != nil, next.deck == nil { start(next, at: 0) }
      if playing { next.deck?.node.play() }
    }
    emit(.advanced(from: from, to: next?.id, epoch: epoch))
  }

  /// The next item began: it is current now, and the old one fades out.
  private func advance() {
    guard let next = nextID.flatMap({ voices[$0] }) else { return }
    let from = currentID
    if let old = from.flatMap({ voices[$0] }) {
      if old.deck != nil, !(old.ended && old.inFlightFrames <= 0) {
        fading.append(old.id)
      } else {
        unbind(old)
      }
    }
    currentID = next.id
    nextID = nil
    epoch &+= 1
    if let from { emit(.advanced(from: from, to: next.id, epoch: epoch)) }
    refill(next)
  }

  private func finishFading(_ voice: Voice) {
    fading.removeAll { $0 == voice.id }
    unbind(voice)
    if voice.closeWhenDone { voices.removeValue(forKey: voice.id) }
  }

  // MARK: - Handoff

  /// How many frames the current and next items overlap: 0 is gapless.
  private func overlapFrames(_ current: Voice, _ next: Voice) -> AVAudioFramePosition {
    guard crossfadeMs > 0, let a = current.decoder, let b = next.decoder, current.id != next.id else { return 0 }
    let requested = AVAudioFramePosition(crossfadeMs / 1000 * format.sampleRate)
    return max(0, min(requested, a.length / 2, b.length / 2))
  }

  /// Keeps the current item's fade-out matching the handoff, and starts the
  /// next item on its own deck once the start time is near.
  private func prepareHandoff() {
    guard let current = currentID.flatMap({ voices[$0] }), let decoder = current.decoder, current.deck != nil else { return }
    let next = nextID.flatMap { voices[$0] }
    let overlap = next.map { $0.decoder == nil || $0.failed ? 0 : overlapFrames(current, $0) } ?? 0
    let fadeOut = overlap > 0 ? FadeOut(start: decoder.length - overlap, frames: overlap) : nil
    if fadeOut != current.fadeOut {
      let scheduledPastFade = [current.fadeOut?.start, fadeOut?.start].compactMap { $0 }.contains { decoder.position > $0 }
      current.fadeOut = fadeOut
      if scheduledPastFade {
        // Audio already queued has the old fade: queue it again from here.
        reschedule(current)
        return
      }
    }
    guard playing, let next, !next.isStarted, next.deck == nil, next.decoder != nil, !next.failed else { return }
    let startPosition: AVAudioFramePosition
    if overlap > 0 {
      guard decoder.position >= decoder.length - overlap || current.ended else { return }
      startPosition = decoder.length - overlap
    } else {
      // Where it ends, before any resampler tail (which the next one overlaps).
      guard current.ended else { return }
      startPosition = min(decoder.length, decoder.position)
    }
    arm(next, after: current, at: startPosition, overlap: overlap)
  }

  /// Starts `next` when `current` reaches track position `startPosition`.
  private func arm(_ next: Voice, after current: Voice, at startPosition: AVAudioFramePosition, overlap: AVAudioFramePosition) {
    guard let node = current.deck?.node,
          let nodeTime = node.lastRenderTime, nodeTime.isSampleTimeValid,
          let playerTime = node.playerTime(forNodeTime: nodeTime)
    else {
      retryArmSoon()
      return
    }
    guard let deck = freeDeck(), let decoder = next.decoder else { return }
    decoder.seek(to: 0)
    bind(next, to: deck)
    next.startOffset = 0
    next.consumedThrough = 0
    next.rampIn = 0
    next.fadeIn = overlap
    refill(next)
    let framesUntilStart = (startPosition - current.startOffset) - playerTime.sampleTime
    if framesUntilStart > 0 {
      deck.node.play(at: AVAudioTime(sampleTime: nodeTime.sampleTime + framesUntilStart, atRate: nodeTime.sampleRate))
    } else {
      deck.node.play()
    }
  }

  private func retryArmSoon() {
    guard !armRetryPending else { return }
    armRetryPending = true
    queue.asyncAfter(deadline: .now() + 0.02) { [weak self] in
      self?.armRetryPending = false
      self?.prepareHandoff()
    }
  }

  /// Drops what `voice` has queued and queues it again from where it is.
  private func reschedule(_ voice: Voice) {
    let position = position(of: voice)
    let wasPlaying = playing
    unbind(voice)
    start(voice, at: position, keepFadeIn: true)
    if wasPlaying { voice.deck?.node.play() }
    prepareHandoff()
  }

  /// How far eased toward a smoothstep the crossfade is: 0 is plain
  /// equal-power, 1 a full S-curve. Partway, each track lingers near full
  /// (or near silent) at the ends and the swap happens through the middle.
  static let fadeEasing = 0.6

  /// A fading-in track's gain `t` of the way through a crossfade (0 to 1).
  /// The fading-out track's is `fadeGain(1 - t)`; the two squared sum to 1,
  /// so loudness holds through the overlap.
  static func fadeGain(_ t: Double) -> Float {
    let t = min(max(t, 0), 1)
    let eased = t + fadeEasing * (t * t * (3 - 2 * t) - t)
    return Float(sin(Double.pi / 2 * eased))
  }

  private func applyFades(_ buffer: AVAudioPCMBuffer, from first: AVAudioFramePosition, voice: Voice) {
    let count = Int(buffer.frameLength)
    let fadeIn = voice.fadeIn
    let fadeOut = voice.fadeOut
    let touchesFadeIn = fadeIn > 0 && first < fadeIn
    let touchesFadeOut = fadeOut.map { first + AVAudioFramePosition(count) > $0.start } ?? false
    let rampEnd = voice.startOffset + voice.rampIn
    let touchesRamp = voice.rampIn > 0 && first < rampEnd
    guard touchesFadeIn || touchesFadeOut || touchesRamp, let channels = buffer.floatChannelData else { return }
    for frame in 0..<count {
      let position = first + AVAudioFramePosition(frame)
      var gain: Float = 1
      if touchesFadeIn, position < fadeIn {
        gain *= Self.fadeGain(Double(position) / Double(fadeIn))
      }
      if touchesRamp, position < rampEnd {
        gain *= Float(max(0, position - voice.startOffset)) / Float(voice.rampIn)
      }
      if let fadeOut, position >= fadeOut.start {
        let progress = min(1, Double(position - fadeOut.start) / Double(fadeOut.frames))
        gain *= Self.fadeGain(1 - progress)
      }
      if gain == 1 { continue }
      for channel in 0..<Int(buffer.format.channelCount) {
        channels[channel][frame] *= gain
      }
    }
  }

  // MARK: - Position

  private func position(of voice: Voice) -> AVAudioFramePosition {
    if let paused = voice.pausedPosition { return paused }
    if let resume = voice.resumePosition { return resume }
    guard let decoder = voice.decoder else { return 0 }
    guard let node = voice.deck?.node, node.isPlaying,
          let nodeTime = node.lastRenderTime, nodeTime.isSampleTimeValid,
          let playerTime = node.playerTime(forNodeTime: nodeTime)
    else {
      return voice.deck == nil ? 0 : voice.startOffset
    }
    let played = max(0, playerTime.sampleTime)
    return min(voice.startOffset + played, decoder.length)
  }

  // MARK: - System

  /// The output changed (a new route or sample rate) and the engine
  /// stopped. Playback picks up where it was, a moment later: when the old
  /// output went away (headphones unplugged), the pause for that arrives
  /// first, so nothing plays from the speaker.
  private func configurationChanged() {
    guard let current = currentID.flatMap({ voices[$0] }), current.deck != nil else { return }
    let position = current.pausedPosition ?? max(current.consumedThrough, position(of: current))
    for id in fading { if let voice = voices[id] { finishFading(voice) } }
    if let next = nextID.flatMap({ voices[$0] }), !next.isStarted { unbind(next) }
    unbind(current)
    clearLimiter()
    current.pausedPosition = position
    queue.asyncAfter(deadline: .now() + 0.25) { [weak self] in
      guard let self, self.playing, self.currentID == current.id, current.deck == nil else { return }
      self.resumeCurrent()
    }
  }

  #if os(macOS)
  private static func useOutputDevice(_ uid: String, on engine: AVAudioEngine) {
    var device = AudioDeviceID(0)
    var cfUID = uid as CFString
    var address = AudioObjectPropertyAddress(
      mSelector: kAudioHardwarePropertyTranslateUIDToDevice,
      mScope: kAudioObjectPropertyScopeGlobal,
      mElement: kAudioObjectPropertyElementMain
    )
    var size = UInt32(MemoryLayout<AudioDeviceID>.size)
    let status = withUnsafeMutablePointer(to: &cfUID) { uidPointer in
      AudioObjectGetPropertyData(
        AudioObjectID(kAudioObjectSystemObject), &address,
        UInt32(MemoryLayout<CFString>.size), uidPointer, &size, &device
      )
    }
    guard status == noErr, device != 0, let unit = engine.outputNode.audioUnit else { return }
    AudioUnitSetProperty(
      unit, kAudioOutputUnitProperty_CurrentDevice, kAudioUnitScope_Global, 0,
      &device, UInt32(MemoryLayout<AudioDeviceID>.size)
    )
  }
  #endif

  private func emit(_ event: Event) {
    onEvent?(event)
  }
}

/// A player node and the equalizer after it.
final class Deck {
  let node = AVAudioPlayerNode()
  let equalizer = AVAudioUnitEQ(numberOfBands: Equalizer.frequencies.count)
  var voice: ItemID?

  init() {
    for (band, frequency) in zip(equalizer.bands, Equalizer.frequencies) {
      band.filterType = .parametric
      band.frequency = Float(frequency)
      band.bandwidth = 1
      band.gain = 0
      band.bypass = false
    }
    equalizer.bypass = true
  }
}

struct FadeOut: Equatable {
  var start: AVAudioFramePosition
  var frames: AVAudioFramePosition
}

/// One item on the audio side.
final class Voice {
  let id: ItemID
  let url: URL
  var decoder: Decoder?
  var failed = false
  var equalizer: Equalizer?
  var deck: Deck?
  /// Bumped whenever the deck's queued audio is dropped, so late callbacks are ignored.
  var generation: UInt64 = 0
  /// The track position at the deck's player time 0.
  var startOffset: AVAudioFramePosition = 0
  var inFlightFrames: AVAudioFramePosition = 0
  var buffersScheduled = 0
  /// The decoder has handed out its last audio.
  var ended = false
  /// Its first audio has played (for a next item: it has taken over).
  var started = false
  var fadeIn: AVAudioFramePosition = 0
  var fadeOut: FadeOut?
  /// A short ramp up from `startOffset`, when it starts mid-track.
  var rampIn: AVAudioFramePosition = 0
  /// Where it was paused, while paused.
  var pausedPosition: AVAudioFramePosition?
  /// Where to start once it can (a seek before it opened, or after the output changed).
  var resumePosition: AVAudioFramePosition?
  /// Roughly how far it has played, kept for when the engine stops underneath it.
  var consumedThrough: AVAudioFramePosition = 0
  var closeWhenDone = false

  init(id: ItemID, url: URL) {
    self.id = id
    self.url = url
  }

  var isStarted: Bool { started }
}

extension AVAudioUnitEQ {
  /// Sets the bands, and the preamp less the headroom they need; nil or flat
  /// bypasses the unit.
  func apply(_ equalizer: Equalizer?, sampleRate: Double) {
    guard let equalizer, !equalizer.isFlat else {
      bypass = true
      return
    }
    for (band, gain) in zip(bands, equalizer.gainsDb) {
      band.gain = Float(gain)
    }
    globalGain = Float(equalizer.outputGainDb(sampleRate: sampleRate))
    bypass = false
  }
}

/// Apple's peak limiter (AUPeakLimiter). Below full scale it passes audio
/// through unchanged, only delayed by its attack time.
enum Limiter {
  /// How far ahead it looks, in seconds (and so its latency). Shorter attack
  /// and release times distort low bass while it limits.
  static let attackSeconds: Float = 0.01
  static let releaseSeconds: Float = 0.06

  static func make() -> AVAudioUnitEffect {
    let unit = AVAudioUnitEffect(audioComponentDescription: AudioComponentDescription(
      componentType: kAudioUnitType_Effect,
      componentSubType: kAudioUnitSubType_PeakLimiter,
      componentManufacturer: kAudioUnitManufacturer_Apple,
      componentFlags: 0,
      componentFlagsMask: 0
    ))
    AudioUnitSetParameter(unit.audioUnit, kLimiterParam_AttackTime, kAudioUnitScope_Global, 0, attackSeconds, 0)
    AudioUnitSetParameter(unit.audioUnit, kLimiterParam_DecayTime, kAudioUnitScope_Global, 0, releaseSeconds, 0)
    return unit
  }
}
