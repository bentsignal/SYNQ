import Foundation
import MediaPlayer
import SynqAudio
import SynqLibrary
import UIKit

/// The Like button the system's Now Playing controls show for the song
/// playing (`MPRemoteCommandCenter.likeCommand`). It writes the way CarPlay's
/// does (`CarPlayPlayer.toggleLike`), and shows the song's state: refreshed
/// when the song changes, when the app leaves the foreground (a like made in
/// the app), and after any native write (`LibraryChanges`).
@MainActor
final class NowPlayingLike {
  static let shared = NowPlayingLike()

  private var target: Any?
  private var observers: [NSObjectProtocol] = []
  private var engineObserver: UUID?
  private var shownSongId: Int?

  private init() {}

  func install() {
    guard target == nil else { return }
    let command = MPRemoteCommandCenter.shared().likeCommand
    command.localizedTitle = "Like"
    command.localizedShortTitle = "Like"
    target = command.addTarget { _ in
      let liked = Self.onMain { CarPlayPlayer.shared.toggleLike() }
      return liked == nil ? .noActionableNowPlayingItem : .success
    }
    engineObserver = PlaybackHub.shared.observe { [weak self] event in
      guard case .state = event else { return }
      self?.refresh(onlyIfSongChanged: true)
    }
    let center = NotificationCenter.default
    for name in [UIApplication.willResignActiveNotification, LibraryChanges.notification] {
      observers.append(center.addObserver(forName: name, object: nil, queue: .main) { _ in
        MainActor.assumeIsolated { NowPlayingLike.shared.refresh(onlyIfSongChanged: false) }
      })
    }
    refresh(onlyIfSongChanged: false)
  }

  /// Shows the playing song's state; the button is off while nothing plays
  /// or before Liked Songs exists.
  private func refresh(onlyIfSongChanged: Bool) {
    let songId = CarPlayPlayer.shared.currentSongId
    if onlyIfSongChanged, songId == shownSongId { return }
    shownSongId = songId
    let command = MPRemoteCommandCenter.shared().likeCommand
    guard let songId, LibraryStore.app.likedPlaylistId() != nil else {
      command.isEnabled = false
      command.isActive = false
      return
    }
    command.isActive = LibraryStore.app.isLiked(songId: songId)
    command.isEnabled = true
  }

  private nonisolated static func onMain<T: Sendable>(_ body: @MainActor () -> T) -> T {
    if Thread.isMainThread { return MainActor.assumeIsolated { body() } }
    return DispatchQueue.main.sync { MainActor.assumeIsolated { body() } }
  }
}
