import MediaPlayer

/// Plays library songs with the app's own queue player
/// (`MPMusicPlayerController.applicationQueuePlayer`): Apple Music streams
/// play in SYNQ, with SYNQ's queue, not the Music app's. The audio itself
/// is rendered by iOS, so SYNQ's equalizer can't reach it.
final class DevicePlayer: MusicQueuePlayer {
  var onChange: (() -> Void)?
  var onError: ((String) -> Void)?

  private let library: DeviceLibrary
  private let player = MPMusicPlayerController.applicationQueuePlayer
  /// Play was asked for and the player hasn't started: shown as loading.
  private var starting = false
  private var observers: [NSObjectProtocol] = []

  init(library: DeviceLibrary) {
    self.library = library
    player.beginGeneratingPlaybackNotifications()
    let center = NotificationCenter.default
    for name in [
      Notification.Name.MPMusicPlayerControllerPlaybackStateDidChange,
      .MPMusicPlayerControllerNowPlayingItemDidChange,
    ] {
      observers.append(
        center.addObserver(forName: name, object: player, queue: .main) { [weak self] _ in
          guard let self else { return }
          if self.player.playbackState == .playing { self.starting = false }
          self.onChange?()
        })
    }
  }

  deinit {
    observers.forEach(NotificationCenter.default.removeObserver)
    player.endGeneratingPlaybackNotifications()
  }

  var isPlaying: Bool {
    switch player.playbackState {
    case .playing, .seekingForward, .seekingBackward: return true
    default: return false
    }
  }

  var snapshot: QueueSnapshot {
    let item = player.nowPlayingItem
    let status: String
    if isPlaying {
      status = "playing"
    } else if starting {
      status = "loading"
    } else if item == nil {
      status = "idle"
    } else {
      status = "paused"
    }
    let position = player.currentPlaybackTime
    return QueueSnapshot(
      status: status,
      songId: item.map { String($0.persistentID) },
      positionMs: position.isFinite ? position * 1000 : 0,
      durationMs: (item?.playbackDuration ?? 0) * 1000
    )
  }

  func play(ids: [String], start: Int) {
    let items = library.mediaItems(ids)
    guard !items.isEmpty else {
      onError?("These songs aren't in your library anymore.")
      return
    }
    let startId = ids.indices.contains(start) ? ids[start] : ids[0]
    let descriptor = MPMusicPlayerMediaItemQueueDescriptor(itemCollection: MPMediaItemCollection(items: items))
    descriptor.startItem = items.first { String($0.persistentID) == startId }
    player.shuffleMode = .off
    player.setQueue(with: descriptor)
    starting = true
    onChange?()
    player.prepareToPlay { [weak self] error in
      DispatchQueue.main.async {
        guard let self else { return }
        if let error {
          self.starting = false
          self.onError?(Self.message(error))
          self.onChange?()
          return
        }
        self.player.play()
      }
    }
  }

  func reorder(ids: [String], index: Int) {
    guard let current = player.nowPlayingItem else {
      play(ids: ids, start: index)
      return
    }
    let before = library.mediaItems(Array(ids.prefix(max(0, index))))
    let after = library.mediaItems(Array(ids.dropFirst(index + 1)))
    player.perform(
      queueTransaction: { queue in
        for item in queue.items where item.persistentID != current.persistentID {
          queue.remove(item)
        }
        if !after.isEmpty {
          queue.insert(Self.descriptor(after), after: current)
        }
        if !before.isEmpty {
          queue.insert(Self.descriptor(before), after: nil)
        }
      },
      completionHandler: { [weak self] _, error in
        guard let error else { return }
        DispatchQueue.main.async { self?.onError?(Self.message(error)) }
      })
  }

  func insert(ids: [String], after index: Int, queue order: [String]) {
    let items = library.mediaItems(ids)
    guard !items.isEmpty else { return }
    guard player.nowPlayingItem != nil, order.indices.contains(index),
      let anchor = library.item(order[index])
    else {
      play(ids: ids, start: 0)
      return
    }
    player.perform(
      queueTransaction: { queue in
        queue.insert(Self.descriptor(items), after: anchor)
      },
      completionHandler: { [weak self] _, error in
        guard let error else { return }
        DispatchQueue.main.async { self?.onError?(Self.message(error)) }
      })
  }

  func resume() {
    guard player.nowPlayingItem != nil else { return }
    starting = !isPlaying
    player.play()
    onChange?()
  }

  func pause() {
    starting = false
    player.pause()
    onChange?()
  }

  func next() {
    player.skipToNextItem()
  }

  /// After 3 seconds, back to the start of the song; before, the one before.
  func previous() {
    if player.currentPlaybackTime > 3 || player.indexOfNowPlayingItem == 0 {
      player.skipToBeginning()
    } else {
      player.skipToPreviousItem()
    }
  }

  func skip(to id: String) {
    guard let item = library.item(id) else { return }
    player.nowPlayingItem = item
    if !isPlaying { player.play() }
  }

  func seek(toMs: Double) {
    player.currentPlaybackTime = max(0, toMs / 1000)
    onChange?()
  }

  func setRepeat(_ mode: String) {
    switch mode {
    case "all": player.repeatMode = .all
    case "one": player.repeatMode = .one
    default: player.repeatMode = .none
    }
  }

  private static func descriptor(_ items: [MPMediaItem]) -> MPMusicPlayerMediaItemQueueDescriptor {
    MPMusicPlayerMediaItemQueueDescriptor(itemCollection: MPMediaItemCollection(items: items))
  }

  /// What to tell someone when a song can't play, most often a streamed
  /// song without an Apple Music subscription.
  private static func message(_ error: Error) -> String {
    let nsError = error as NSError
    if nsError.domain == MPErrorDomain {
      switch MPError.Code(rawValue: nsError.code) {
      case .permissionDenied:
        return "SYNQ isn't allowed to use your music library. Turn on Media & Apple Music for SYNQ in Settings."
      case .cloudServiceCapabilityMissing, .requestTimedOut, .notFound:
        return "This song needs an Apple Music subscription, or isn't available to stream right now."
      case .networkConnectionFailed:
        return "Couldn't reach Apple Music. Check your connection and try again."
      default:
        break
      }
    }
    return nsError.localizedDescription
  }
}
