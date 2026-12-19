import AVFoundation
import Combine
import Foundation
import MusicKit
import SynqAudio

/// Plays the queue's Apple Music songs for SYNQ's engine with MusicKit's
/// `ApplicationMusicPlayer`: the engine hands it a run of consecutive Apple
/// Music entries, and it reports where it is in the run and when the run is
/// over.
@MainActor
final class MusicKitStreamPlayer: StreamPlayer {
  var onEvent: (@MainActor (StreamPlayerEvent) -> Void)?
  var repeatsOne = false {
    didSet { player.state.repeatMode = repeatsOne ? .one : MusicPlayer.RepeatMode.none }
  }

  private let player = ApplicationMusicPlayer.shared
  /// The run, as ids, and which of them is current.
  private var run = [String]()
  private var index = 0
  /// The run index of each entry in the player's queue (songs Apple Music
  /// doesn't have are left out of the queue).
  private var entryRunIndex = [Int]()
  private var durations = [Int: Double]()
  /// Bumped by each load, so a late answer for an older one is dropped.
  private var generation = 0
  /// Play was asked for and hasn't started: shown as loading.
  private var starting = false
  /// A load is between setting the queue and starting it. Play and pause
  /// meanwhile only change `wantsPlay`: a second `play()` while the player
  /// prepares cancels the first (MPMusicPlayerControllerErrorDomain 6).
  private var loading = false
  /// Whether the load should start playing once it's ready.
  private var wantsPlay = false
  /// Paused on request, so a pause at the end of the run isn't mistaken for
  /// one, and the reverse.
  private var pausedOnRequest = true
  private var stateObserver: AnyCancellable?
  private var queueObserver: AnyCancellable?

  private var sessionObserver: NSObjectProtocol?

  init() {
    sessionObserver = NotificationCenter.default.addObserver(
      forName: AVAudioSession.interruptionNotification, object: nil, queue: .main
    ) { notification in
      let type = (notification.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt) ?? 99
      MainActor.assumeIsolated { AppleMusicLog.shared.add("audio session interruption, type \(type) (1 began, 0 ended)") }
    }
    stateObserver = player.state.objectWillChange.sink { [weak self] _ in
      // objectWillChange fires before the change: read it on the next turn.
      DispatchQueue.main.async { self?.stateChanged() }
    }
  }

  var isPlaying: Bool {
    switch player.state.playbackStatus {
    case .playing, .seekingForward, .seekingBackward: return true
    default: return false
    }
  }

  var isLoading: Bool { starting && !isPlaying }

  var positionMs: Double {
    let time = player.playbackTime
    return time.isFinite ? max(0, time * 1000) : 0
  }

  var durationMs: Double { durations[index] ?? 0 }

  func load(_ ids: [String], index: Int, positionMs: Double, play: Bool) {
    let session = AVAudioSession.sharedInstance()
    log("load \(ids.count) ids, index \(index), at \(Int(positionMs)) ms, play \(play); session \(session.category.rawValue), options \(session.categoryOptions.rawValue), other audio \(session.isOtherAudioPlaying)")
    generation += 1
    let generation = generation
    run = ids
    self.index = index
    starting = play
    pausedOnRequest = !play
    wantsPlay = play
    loading = true
    onEvent?(.changed)
    Task { @MainActor in
      do {
        let songs = try await SongCache.shared.songs(for: ids)
        log("resolved \(songs.compactMap { $0 }.count) of \(ids.count) songs")
        guard generation == self.generation else { return }
        var entries = [MusicKit.MusicPlayer.Queue.Entry]()
        var runIndex = [Int]()
        var start: MusicKit.MusicPlayer.Queue.Entry?
        durations = [:]
        for (position, song) in songs.enumerated() {
          guard let song else { continue }
          let entry = MusicKit.MusicPlayer.Queue.Entry(song)
          entries.append(entry)
          runIndex.append(position)
          durations[position] = (song.duration ?? 0) * 1000
          if position == index { start = entry }
        }
        guard let start else {
          loading = false
          fail(index, AppleMusicError.unavailable)
          return
        }
        entryRunIndex = runIndex
        player.queue = ApplicationMusicPlayer.Queue(entries, startingAt: start)
        observeQueue()
        log("queue set, preparing")
        try await player.prepareToPlay()
        log("prepared, wantsPlay \(wantsPlay)")
        guard generation == self.generation else { return }
        loading = false
        if positionMs > 0 { player.playbackTime = positionMs / 1000 }
        if wantsPlay { await startPlaying(generation) } else { starting = false }
        onEvent?(.changed)
      } catch {
        log("load failed: \(Self.describe(error))")
        guard generation == self.generation else { return }
        loading = false
        // Superseded by a newer request; that one reports for itself.
        if Self.isCancellation(error) {
          if wantsPlay { await startPlaying(generation) }
          return
        }
        fail(self.index, error)
      }
    }
  }

  /// Starts the player, once: a cancelled start is tried again a moment
  /// later, and only another failure counts as the song's.
  private func startPlaying(_ generation: Int, retried: Bool = false) async {
    log("play()\(retried ? " again" : "")")
    do {
      try await player.play()
      log("play() returned, status \(status)")
      watchStart(generation)
    } catch {
      log("play() failed: \(Self.describe(error))")
      guard generation == self.generation, wantsPlay else { return }
      if Self.isCancellation(error), !retried {
        try? await Task.sleep(nanoseconds: 300_000_000)
        guard generation == self.generation, wantsPlay, !isPlaying else { return }
        await startPlaying(generation, retried: true)
        return
      }
      if Self.isCancellation(error) { return }
      fail(index, error)
    }
  }

  /// If the player still isn't playing a moment after starting, asks once
  /// more: right after a new queue it can take the request and not start.
  private func watchStart(_ generation: Int) {
    DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { [weak self] in
      guard let self, generation == self.generation, self.wantsPlay, !self.isPlaying,
            self.player.state.playbackStatus != .interrupted else { return }
      self.log("not playing 1.5 s after play(), status \(self.status): asking again")
      Task { @MainActor in
        do {
          try await self.player.play()
          self.log("second play() returned, status \(self.status)")
        } catch {
          self.log("second play() failed: \(Self.describe(error))")
        }
      }
    }
  }

  private var status: String { "\(player.state.playbackStatus)" }

  private func log(_ line: String) { AppleMusicLog.shared.add(line) }

  static func describe(_ error: Error) -> String {
    let ns = error as NSError
    return "\(ns.domain) \(ns.code): \(error.localizedDescription)"
  }

  /// A request a newer one replaced, not a song that can't play.
  static func isCancellation(_ error: Error) -> Bool {
    if error is CancellationError { return true }
    let error = error as NSError
    return error.code == 6
      && (error.domain == "MPMusicPlayerControllerErrorDomain" || error.domain == "MPErrorDomain")
  }

  func skip(to index: Int, play: Bool) {
    log("skip to \(index), play \(play)")
    guard let position = entryRunIndex.firstIndex(of: index) else {
      load(run, index: index, positionMs: 0, play: play)
      return
    }
    let entries = player.queue.entries
    guard entries.indices.contains(position) else {
      load(run, index: index, positionMs: 0, play: play)
      return
    }
    self.index = index
    player.queue.currentEntry = entries[position]
    player.playbackTime = 0
    if play { self.play() } else { onEvent?(.changed) }
  }

  func replaceUpcoming(_ ids: [String]) {
    guard run.indices.contains(index) else { return }
    generation += 1
    let generation = generation
    let currentDuration = durations[index]
    run = [run[index]] + ids
    index = 0
    Task { @MainActor in
      guard let songs = try? await SongCache.shared.songs(for: ids), generation == self.generation,
            let current = player.queue.currentEntry
      else { return }
      var entries: [MusicKit.MusicPlayer.Queue.Entry] = [current]
      var runIndex = [0]
      durations = [0: currentDuration ?? 0]
      for (offset, song) in songs.enumerated() {
        guard let song else { continue }
        entries.append(MusicKit.MusicPlayer.Queue.Entry(song))
        runIndex.append(offset + 1)
        durations[offset + 1] = (song.duration ?? 0) * 1000
      }
      entryRunIndex = runIndex
      player.queue.entries = ApplicationMusicPlayer.Queue.Entries(entries)
    }
  }

  func play() {
    log("engine play, loading \(loading), status \(status)")
    pausedOnRequest = false
    wantsPlay = true
    if !isPlaying { starting = true }
    onEvent?(.changed)
    // The load starts it when it's ready.
    guard !loading, !isPlaying else { return }
    let generation = generation
    Task { @MainActor in await startPlaying(generation) }
  }

  func pause() {
    log("engine pause, loading \(loading)")
    pausedOnRequest = true
    wantsPlay = false
    starting = false
    if !loading { player.pause() }
    onEvent?(.changed)
  }

  func stop() {
    log("stop")
    generation += 1
    pausedOnRequest = true
    wantsPlay = false
    loading = false
    starting = false
    run = []
    entryRunIndex = []
    queueObserver = nil
    player.stop()
  }

  func seek(toMs: Double) {
    player.playbackTime = max(0, toMs / 1000)
  }

  // MARK: - Following the player

  private func observeQueue() {
    queueObserver = player.queue.objectWillChange.sink { [weak self] _ in
      DispatchQueue.main.async { self?.queueChanged() }
    }
  }

  private func queueChanged() {
    guard !run.isEmpty, let current = player.queue.currentEntry,
          let position = player.queue.entries.firstIndex(of: current),
          entryRunIndex.indices.contains(position)
    else { return }
    let runIndex = entryRunIndex[position]
    guard runIndex != index else { return }
    index = runIndex
    onEvent?(.advanced(index: runIndex))
  }

  private func stateChanged() {
    log("state \(status), entry \(player.queue.currentEntry?.title ?? "none"), at \(Int(positionMs)) ms")
    guard !run.isEmpty else { return }
    if isPlaying { starting = false }
    if !isPlaying, !starting, !pausedOnRequest {
      if endedRun {
        pausedOnRequest = true
        onEvent?(.ended)
        return
      }
      settle()
    }
    onEvent?(.changed)
  }

  /// Between songs, and while one buffers, the player reports a pause for
  /// a moment nobody asked for. Shown as loading, not paused, unless it
  /// lasts: the now-playing marks would flicker otherwise.
  private func settle() {
    starting = true
    let generation = generation
    DispatchQueue.main.asyncAfter(deadline: .now() + Self.settleSeconds) { [weak self] in
      guard let self, generation == self.generation, self.starting, !self.isPlaying else { return }
      self.starting = false
      if !self.pausedOnRequest, self.endedRun {
        self.pausedOnRequest = true
        self.onEvent?(.ended)
      } else {
        self.onEvent?(.changed)
      }
    }
  }

  private static let settleSeconds = 0.8

  /// The player stopped by itself on the run's last entry, at its end (or
  /// back at its start, as it leaves a finished queue).
  private var endedRun: Bool {
    if player.state.playbackStatus == .interrupted { return false }
    guard entryRunIndex.last == index else { return false }
    if player.queue.currentEntry == nil || player.state.playbackStatus == .stopped { return true }
    let duration = durationMs
    return positionMs < 500 || (duration > 0 && positionMs >= duration - 1500)
  }

  private func fail(_ index: Int, _ error: Error) {
    log("failed song \(index): \(Self.describe(error))")
    starting = false
    onEvent?(.failed(index: index, message: Self.message(error)))
  }

  /// What to tell someone when a song can't play, most often without an
  /// Apple Music subscription.
  static func message(_ error: Error) -> String {
    if let error = error as? AppleMusicError { return error.errorDescription ?? "Couldn't play this song." }
    if error is MusicTokenRequestError {
      return "SYNQ couldn't connect to Apple Music. Check that MusicKit is turned on for the app, then try again."
    }
    let description = error.localizedDescription
    if description.localizedCaseInsensitiveContains("subscription") || description.localizedCaseInsensitiveContains("permission") {
      return "Apple Music songs need an Apple Music subscription."
    }
    return "Couldn't play this song from Apple Music. \(description)"
  }
}
