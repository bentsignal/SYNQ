import CarPlay
import MediaPlayer
import OSLog
import SynqAudio
import UIKit

/// The CarPlay scene (`CPTemplateApplicationSceneSessionRoleApplication` in
/// the scene manifest, `with-carplay.cjs`). CarPlay can connect while the
/// phone is locked and the app was never opened, so nothing here touches
/// JavaScript: the library comes from `LibraryReader`, and playback goes
/// through the shared engine (`CarPlayPlayer`).
@MainActor
@objc(SynqCarPlaySceneDelegate)
public final class CarPlaySceneDelegate: UIResponder, CPTemplateApplicationSceneDelegate {
  private var interfaceController: CPInterfaceController?
  private var browser: CarPlayBrowser?

  public func templateApplicationScene(
    _ templateApplicationScene: CPTemplateApplicationScene,
    didConnect interfaceController: CPInterfaceController
  ) {
    self.interfaceController = interfaceController
    let player = CarPlayPlayer.shared
    player.start()
    player.restoreIfIdle()
    let browser = CarPlayBrowser(interfaceController: interfaceController)
    self.browser = browser
    interfaceController.delegate = browser
    interfaceController.setRootTemplate(browser.tabBar, animated: false, completion: nil)
    player.onChange = { [weak browser] in browser?.playbackChanged() }
    browser.playbackChanged()
  }

  public func templateApplicationScene(
    _ templateApplicationScene: CPTemplateApplicationScene,
    didDisconnectInterfaceController interfaceController: CPInterfaceController
  ) {
    CarPlayPlayer.shared.saveIfDetached()
    CarPlayPlayer.shared.onChange = nil
    browser?.disconnect()
    browser = nil
    self.interfaceController = nil
  }
}

/// The tabs, their lists, and Now Playing.
@MainActor
final class CarPlayBrowser: NSObject, CPInterfaceControllerDelegate, @preconcurrency CPNowPlayingTemplateObserver {
  private weak var interfaceController: CPInterfaceController?
  private let songs = CPListTemplate(title: "Songs", sections: [])
  private let playlists = CPListTemplate(title: "Playlists", sections: [])
  private let artists = CPListTemplate(title: "Artists", sections: [])
  private let albums = CPListTemplate(title: "Albums", sections: [])
  private(set) var tabBar: CPTabBarTemplate!
  /// Song lists on screen, refreshed when the library changes under them.
  private var songLists: [ObjectIdentifier: SongSource] = [:]
  private var upNext: CPListTemplate?
  private var likedNow: Bool?
  private var likedSongId: Int?
  /// What the Like button last showed (nil: no Like button). Replacing Now
  /// Playing's buttons redraws them all, so they're replaced only when this
  /// changes; Shuffle and Repeat follow the remote command center instead.
  private var shownLike: Bool??
  /// What Shuffle and Repeat last showed. CarPlay redraws both buttons on
  /// any write to the command center's shuffle or repeat type, even of the
  /// same value, so they're written only when they change.
  private var shownShuffle: MPShuffleType?
  private var shownRepeat: MPRepeatType?
  private var commandTargets: [(MPRemoteCommand, Any)] = []
  /// When Shuffle or Repeat last changed, and whether by its button or its
  /// remote command. In case a tap arrives as both, the other one within a
  /// moment is ignored.
  private var lastToggle: [Toggle: (at: Date, fromButton: Bool)] = [:]

  private enum Toggle {
    case shuffle
    case repeatMode
  }

  private let images = ArtworkCache()

  init(interfaceController: CPInterfaceController) {
    self.interfaceController = interfaceController
    super.init()
    songs.tabTitle = "Songs"
    songs.tabImage = UIImage(systemName: "music.note")
    playlists.tabTitle = "Playlists"
    playlists.tabImage = UIImage(systemName: "music.note.list")
    artists.tabTitle = "Artists"
    artists.tabImage = UIImage(systemName: "music.microphone")
    albums.tabTitle = "Albums"
    albums.tabImage = UIImage(systemName: "square.stack")
    // Four tabs, the most an audio app may count on, so Liked Songs leads
    // Playlists, as on the phone.
    let tabs = [songs, playlists, artists, albums]
    for template in tabs {
      template.emptyViewTitleVariants = ["Nothing here yet"]
    }
    tabBar = CPTabBarTemplate(templates: tabs)
    songLists[ObjectIdentifier(songs)] = SongSource(kind: .library, id: nil)
    reloadAll()

    let nowPlaying = CPNowPlayingTemplate.shared
    nowPlaying.isUpNextButtonEnabled = true
    nowPlaying.upNextTitle = "Up Next"
    nowPlaying.add(self)
    installCommands()
  }

  func disconnect() {
    CPNowPlayingTemplate.shared.remove(self)
    for (command, target) in commandTargets {
      command.removeTarget(target)
      command.isEnabled = false
    }
    commandTargets.removeAll()
  }

  // MARK: - Lists

  private func reloadAll() {
    reloadSongs(songs, source: SongSource(kind: .library, id: nil))
    reloadCollections(playlists, LibraryReader.playlists())
    reloadCollections(artists, LibraryReader.artists())
    reloadCollections(albums, LibraryReader.albums())
  }

  private func reloadCollections(_ template: CPListTemplate, _ collections: [LibraryCollection]) {
    let items = collections.prefix(CPListTemplate.maximumItemCount).map { collection in
      let item = CPListItem(text: collection.name, detailText: collection.detail)
      item.accessoryType = .disclosureIndicator
      if collection.source.kind == .liked && collection.artworkURL == nil {
        item.setImage(UIImage(systemName: "heart.fill"))
      }
      images.load(collection.artworkURL, into: item)
      item.handler = { [weak self] _, completion in
        self?.open(collection)
        completion()
      }
      return item
    }
    template.updateSections([CPListSection(items: Array(items))])
  }

  private func open(_ collection: LibraryCollection) {
    let template = CPListTemplate(title: collection.name, sections: [])
    template.emptyViewTitleVariants = ["No songs"]
    songLists[ObjectIdentifier(template)] = collection.source
    reloadSongs(template, source: collection.source)
    interfaceController?.pushTemplate(template, animated: true, completion: nil)
  }

  /// A Shuffle row, then the songs. A tap plays the list from that song.
  private func reloadSongs(_ template: CPListTemplate, source: SongSource) {
    let songs = LibraryReader.songs(in: source)
    guard !songs.isEmpty else {
      template.updateSections([])
      return
    }
    let shuffle = CPListItem(text: "Shuffle", detailText: nil, image: UIImage(systemName: "shuffle"))
    shuffle.handler = { [weak self] _, completion in
      CarPlayPlayer.shared.play(songs, source: source, startIndex: nil, shuffle: true)
      self?.showNowPlaying()
      completion()
    }
    let limit = CPListTemplate.maximumItemCount - 1
    let playing = CarPlayPlayer.shared.currentSongId
    let rows = songs.prefix(limit).enumerated().map { index, song in
      let item = CPListItem(text: song.title, detailText: song.artist)
      item.isPlaying = song.id == playing
      item.playingIndicatorLocation = .trailing
      images.load(song.artworkURL(small: true), into: item)
      item.handler = { [weak self] _, completion in
        CarPlayPlayer.shared.play(songs, source: source, startIndex: index, shuffle: nil)
        self?.showNowPlaying()
        completion()
      }
      return item
    }
    template.updateSections([CPListSection(items: [shuffle]), CPListSection(items: Array(rows))])
  }

  private func showNowPlaying() {
    guard let interfaceController,
      !(interfaceController.topTemplate is CPNowPlayingTemplate)
    else { return }
    interfaceController.pushTemplate(CPNowPlayingTemplate.shared, animated: true, completion: nil)
  }

  // MARK: - Library changes

  /// Lists are read again each time one comes back on screen, which picks up
  /// whatever changed in the app meanwhile (a like, a new playlist).
  func templateWillAppear(_ aTemplate: CPTemplate, animated: Bool) {
    if aTemplate === playlists {
      reloadCollections(playlists, LibraryReader.playlists())
    } else if aTemplate === artists {
      reloadCollections(artists, LibraryReader.artists())
    } else if aTemplate === albums {
      reloadCollections(albums, LibraryReader.albums())
    } else if let list = aTemplate as? CPListTemplate, let source = songLists[ObjectIdentifier(list)] {
      reloadSongs(list, source: source)
    } else if aTemplate is CPNowPlayingTemplate {
      likedSongId = nil
      playbackChanged()
    }
  }

  func templateDidDisappear(_ aTemplate: CPTemplate, animated: Bool) {
    // Pushed song lists leave for good when popped.
    if let list = aTemplate as? CPListTemplate, list !== songs,
      interfaceController?.templates.contains(where: { $0 === list }) != true
    {
      songLists.removeValue(forKey: ObjectIdentifier(list))
      if list === upNext { upNext = nil }
    }
  }

  // MARK: - Now Playing

  /// The track, play state, shuffle, or repeat changed.
  func playbackChanged() {
    let player = CarPlayPlayer.shared
    let songId = player.currentSongId
    if songId != likedSongId {
      likedSongId = songId
      likedNow = songId.map { LibraryReader.isLiked(songId: $0) }
    }
    updateButtons()
    if let upNext { reloadUpNext(upNext) }
  }

  private func updateButtons() {
    let player = CarPlayPlayer.shared
    // CarPlay draws its own Shuffle and Repeat buttons from these, without
    // replacing any button.
    let center = MPRemoteCommandCenter.shared()
    let shuffleType: MPShuffleType = player.shuffle ? .items : .off
    if shuffleType != shownShuffle {
      shownShuffle = shuffleType
      center.changeShuffleModeCommand.currentShuffleType = shuffleType
      carPlayLog.notice("shows shuffle \(shuffleType == .off ? "off" : "on", privacy: .public)")
    }
    let repeatMode = player.repeatMode
    let repeatType: MPRepeatType = repeatMode == .one ? .one : repeatMode == .all ? .all : .off
    if repeatType != shownRepeat {
      shownRepeat = repeatType
      center.changeRepeatModeCommand.currentRepeatType = repeatType
      carPlayLog.notice("shows repeat \(repeatMode.rawValue, privacy: .public)")
    }

    let like: Bool? = LibraryReader.likedPlaylistId() == nil ? nil : likedNow
    guard shownLike != .some(like) else { return }
    shownLike = .some(like)
    carPlayLog.notice("replaces the buttons")
    var buttons: [CPNowPlayingButton] = []
    if let like {
      buttons.append(CPNowPlayingImageButton(image: UIImage(systemName: like ? "heart.fill" : "heart")!) { [weak self] _ in
        guard let self else { return }
        if let liked = CarPlayPlayer.shared.toggleLike() {
          self.likedNow = liked
          self.updateButtons()
        }
      })
    }
    buttons.append(CPNowPlayingShuffleButton { [weak self] _ in self?.toggle(.shuffle, to: nil) })
    buttons.append(CPNowPlayingRepeatButton { [weak self] _ in self?.toggle(.repeatMode, to: nil) })
    CPNowPlayingTemplate.shared.updateNowPlayingButtons(buttons)
  }

  /// Shuffle on or off, or Repeat to its next mode. `target` is what a remote
  /// command asked for (Shuffle on or off; Repeat's mode); nil from a button.
  private func toggle(_ which: Toggle, to target: Any?) {
    let now = Date()
    let fromButton = target == nil
    if let last = lastToggle[which], last.fromButton != fromButton, now.timeIntervalSince(last.at) < 0.3 { return }
    let player = CarPlayPlayer.shared
    switch which {
    case .shuffle:
      let on = target as? Bool ?? !player.shuffle
      if on != player.shuffle { player.toggleShuffle() }
    case .repeatMode:
      if let mode = target as? RepeatMode {
        while player.repeatMode != mode { player.cycleRepeat() }
      } else {
        player.cycleRepeat()
      }
    }
    lastToggle[which] = (now, fromButton)
    carPlayLog.notice("\(which == .shuffle ? "shuffle" : "repeat", privacy: .public) from \(fromButton ? "button" : "command", privacy: .public)")
    updateButtons()
  }

  /// The commands behind CarPlay's Shuffle and Repeat buttons (and Siri's
  /// "turn on shuffle"), while CarPlay is connected.
  private func installCommands() {
    let center = MPRemoteCommandCenter.shared()
    func add(_ command: MPRemoteCommand, _ handle: @escaping @MainActor (MPRemoteCommandEvent) -> Bool) {
      command.isEnabled = true
      let target = command.addTarget { event in
        onMainSync { handle(event) } ? .success : .commandFailed
      }
      commandTargets.append((command, target))
    }
    add(center.changeShuffleModeCommand) { [weak self] event in
      guard let self, let event = event as? MPChangeShuffleModeCommandEvent else { return false }
      self.toggle(.shuffle, to: event.shuffleType != .off)
      return true
    }
    add(center.changeRepeatModeCommand) { [weak self] event in
      guard let self, let event = event as? MPChangeRepeatModeCommandEvent else { return false }
      let mode: RepeatMode = event.repeatType == .one ? .one : event.repeatType == .all ? .all : .off
      self.toggle(.repeatMode, to: mode)
      return true
    }
  }

  func nowPlayingTemplateUpNextButtonTapped(_ nowPlayingTemplate: CPNowPlayingTemplate) {
    let template = CPListTemplate(title: "Up Next", sections: [])
    template.emptyViewTitleVariants = ["Nothing up next"]
    upNext = template
    reloadUpNext(template)
    interfaceController?.pushTemplate(template, animated: true, completion: nil)
  }

  /// The songs after the one playing; a tap skips to it.
  private func reloadUpNext(_ template: CPListTemplate) {
    let player = CarPlayPlayer.shared
    let tracks = player.tracks
    let start = (player.currentIndex ?? -1) + 1
    guard start < tracks.count else {
      template.updateSections([])
      return
    }
    let items = (start..<min(tracks.count, start + CPListTemplate.maximumItemCount)).map { index in
      let track = tracks[index]
      let item = CPListItem(text: track.title, detailText: track.artist)
      images.load(track.artworkURL, into: item)
      item.handler = { [weak self] _, completion in
        CarPlayPlayer.shared.skip(to: index)
        if let self, let interfaceController = self.interfaceController {
          interfaceController.popTemplate(animated: true, completion: nil)
        }
        completion()
      }
      return item
    }
    template.updateSections([CPListSection(items: items)])
  }
}

/// CarPlay's taps, in the phone's log (Console.app).
let carPlayLog = Logger(subsystem: "com.directedbyshawn.synq", category: "carplay")

/// Runs `body` on the main thread and returns its result.
private func onMainSync<T>(_ body: @MainActor () -> T) -> T {
  if Thread.isMainThread { return MainActor.assumeIsolated { body() } }
  return DispatchQueue.main.sync { MainActor.assumeIsolated { body() } }
}

/// List artwork, decoded small off the main thread and kept by file.
@MainActor
final class ArtworkCache {
  private let cache = NSCache<NSURL, UIImage>()
  private let queue = DispatchQueue(label: "synq.carplay.artwork", qos: .userInitiated)

  func load(_ url: URL?, into item: CPListItem) {
    guard let url else { return }
    if let image = cache.object(forKey: url as NSURL) {
      item.setImage(image)
      return
    }
    let size = CPListItem.maximumImageSize
    // Car screens are 2x or 3x; drawing at 3x looks right on both.
    let scale: CGFloat = 3
    let box = ItemBox(item: item)
    queue.async { [weak self] in
      let format = UIGraphicsImageRendererFormat()
      format.scale = scale
      guard let source = UIImage(contentsOfFile: url.path) else { return }
      let image = UIGraphicsImageRenderer(size: size, format: format).image { _ in
        source.draw(in: CGRect(origin: .zero, size: size))
      }
      DispatchQueue.main.async {
        MainActor.assumeIsolated {
          self?.cache.setObject(image, forKey: url as NSURL)
          box.item.setImage(image)
        }
      }
    }
  }

  private struct ItemBox: @unchecked Sendable {
    let item: CPListItem
  }
}
