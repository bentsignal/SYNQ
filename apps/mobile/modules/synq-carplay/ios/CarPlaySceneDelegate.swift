import CarPlay
import ImageIO
import MediaPlayer
import SynqAudio
import SynqLibrary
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
    NowPlayingLike.shared.install()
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
  /// What Now Playing's buttons last showed. Replacing them redraws them, so
  /// they're replaced only when this changes.
  private var shownButtons: ButtonState?

  private let images = ArtworkCache()
  private var libraryObserver: NSObjectProtocol?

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

    // Siri, Shortcuts, or the lock screen liking the song playing updates the heart here too.
    libraryObserver = NotificationCenter.default.addObserver(
      forName: LibraryChanges.notification, object: nil, queue: .main
    ) { [weak self] _ in
      MainActor.assumeIsolated {
        self?.likedSongId = nil
        self?.playbackChanged()
      }
    }
  }

  func disconnect() {
    CPNowPlayingTemplate.shared.remove(self)
    if let libraryObserver { NotificationCenter.default.removeObserver(libraryObserver) }
    libraryObserver = nil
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
      likedNow = songId.map { LibraryStore.app.isLiked(songId: $0) }
    }
    updateButtons()
    if let upNext { reloadUpNext(upNext) }
  }

  private struct ButtonState: Equatable {
    var liked: Bool?
    var shuffle: Bool
    var repeatMode: RepeatMode
  }

  private func updateButtons() {
    let player = CarPlayPlayer.shared
    show(ButtonState(
      liked: LibraryStore.app.likedPlaylistId() == nil ? nil : likedNow,
      shuffle: player.shuffle,
      repeatMode: player.repeatMode
    ))
  }

  /// Replaces Now Playing's buttons when what they show changed. Replacing
  /// redraws them all, so it happens once per change.
  private func show(_ state: ButtonState) {
    guard state != shownButtons else { return }
    shownButtons = state
    var buttons: [CPNowPlayingButton] = []
    if let likedNow = state.liked {
      let like = CPNowPlayingImageButton(image: UIImage(systemName: likedNow ? "heart.fill" : "heart")!) { [weak self] _ in
        guard let self else { return }
        if let liked = CarPlayPlayer.shared.toggleLike() {
          self.likedNow = liked
          self.updateButtons()
        }
      }
      buttons.append(like)
    }
    // Image buttons, not CPNowPlayingShuffleButton and CPNowPlayingRepeatButton:
    // those follow the remote command center, and flickered more in a car.
    // A tap shows its result before doing the work: CarPlay drops the button's
    // pressed look as the finger lifts, and until the new buttons arrive it
    // looks unchanged, a flicker as long as the work takes.
    let shuffle = CPNowPlayingImageButton(image: UIImage(systemName: "shuffle")!) { [weak self] _ in
      guard let self, let shown = self.shownButtons else { return }
      self.show(ButtonState(liked: shown.liked, shuffle: !shown.shuffle, repeatMode: shown.repeatMode))
      CarPlayPlayer.shared.toggleShuffle()
      self.updateButtons()
    }
    shuffle.isSelected = state.shuffle
    buttons.append(shuffle)
    let repeatMode = state.repeatMode
    let repeatButton = CPNowPlayingImageButton(
      image: UIImage(systemName: repeatMode == .one ? "repeat.1" : "repeat")!
    ) { [weak self] _ in
      guard let self, let shown = self.shownButtons else { return }
      self.show(ButtonState(liked: shown.liked, shuffle: shown.shuffle, repeatMode: shown.repeatMode.next))
      CarPlayPlayer.shared.cycleRepeat()
      self.updateButtons()
    }
    repeatButton.isSelected = repeatMode != .off
    buttons.append(repeatButton)
    CPNowPlayingTemplate.shared.updateNowPlayingButtons(buttons)

    let center = MPRemoteCommandCenter.shared()
    center.changeShuffleModeCommand.currentShuffleType = state.shuffle ? .items : .off
    center.changeRepeatModeCommand.currentRepeatType =
      repeatMode == .one ? .one : repeatMode == .all ? .all : .off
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

extension RepeatMode {
  /// Off → all → one → off, as the Repeat button cycles.
  var next: RepeatMode {
    switch self {
    case .off: return .all
    case .all: return .one
    case .one: return .off
    }
  }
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
      // A library cover carries a 200 px preview in its header, which is
      // all a row needs; anything else is scaled down as it's read.
      let pixels = Int(max(size.width, size.height) * scale)
      let options: [CFString: Any] = [
        kCGImageSourceCreateThumbnailFromImageIfAbsent: true,
        kCGImageSourceCreateThumbnailWithTransform: true,
        kCGImageSourceShouldCacheImmediately: true,
        kCGImageSourceThumbnailMaxPixelSize: pixels,
      ]
      guard let file = CGImageSourceCreateWithURL(url as CFURL, nil),
        let thumbnail = CGImageSourceCreateThumbnailAtIndex(file, 0, options as CFDictionary)
      else { return }
      let source = UIImage(cgImage: thumbnail)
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
