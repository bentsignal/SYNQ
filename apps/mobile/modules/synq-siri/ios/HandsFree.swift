import Foundation
import Intents
import SynqAudio
import SynqLibrary

/// Everything Siri and Shortcuts can do with SYNQ, natively, so it works with
/// the app closed or the phone locked, before React Native starts: SiriKit's
/// media intents (`SiriIntents`) and the App Intents in the app target
/// (`app/SynqAppIntents.swift`, added by `plugins/with-siri.cjs`) both call
/// these. Library writes go through `LibraryStore`, made as `@synq/db` makes
/// them, and tell the app to refresh (`LibraryChanges`).
@MainActor
public enum HandsFree {
  public struct Song: Sendable, Equatable {
    public let id: Int
    public let title: String
  }

  public enum LikeResult: Sendable, Equatable {
    case done(Song, liked: Bool)
    /// Nothing is playing or queued.
    case noSong
    case failed
  }

  public enum AddResult: Sendable, Equatable {
    case added(Song, playlist: String, created: Bool)
    /// The playlist already had it.
    case alreadyThere(Song, playlist: String)
    case noSong
    case failed
  }

  public enum Item: Sendable, Equatable {
    case playlist(Int)
    case album(Int)
    case artist(Int)
    /// The library in title order, from this song.
    case song(Int)
    /// Every song.
    case library
    case liked
  }

  // MARK: - The song playing

  /// The song playing or paused: the engine's current entry, else the stored
  /// session's (the app was closed, so nothing is loaded yet).
  public static func currentSong() -> Song? {
    let songId =
      SynqPlayback.engine.snapshot().trackId.flatMap(songId(ofKey:))
      ?? PlayerSession.stored().flatMap { session in session.songIds[safe: session.index] }
    guard let songId, let title = LibraryStore.app.songTitle(songId) else { return nil }
    return Song(id: songId, title: title)
  }

  /// A queue entry's song: its key's leading digits (`12.1a` from
  /// JavaScript, `12:c1` from CarPlay, `12.S3` from Siri).
  nonisolated static func songId(ofKey key: String) -> Int? {
    Int(key.prefix { ("0"..."9").contains($0) })
  }

  // MARK: - Likes

  public static func setCurrentSongLiked(_ liked: Bool) -> LikeResult {
    guard let song = currentSong() else { return .noSong }
    return setLiked(song, liked)
  }

  static func setLiked(_ song: Song, _ liked: Bool) -> LikeResult {
    guard LibraryStore.app.setLiked(songId: song.id, liked) else { return .failed }
    LibraryChanges.post()
    return .done(song, liked: liked)
  }

  // MARK: - Playlists

  /// Adds the song playing to the playlist a spoken name means, making it
  /// when there's none (`LibraryStore.addSong(_:toPlaylistNamed:)`).
  public static func addCurrentSong(toPlaylistNamed name: String) -> AddResult {
    guard let song = currentSong() else { return .noSong }
    return add(song, toPlaylistNamed: name)
  }

  public static func addCurrentSong(toPlaylist playlistId: Int) -> AddResult {
    guard let song = currentSong() else { return .noSong }
    return result(song, LibraryStore.app.addSong(song.id, toPlaylist: playlistId))
  }

  static func add(_ song: Song, toPlaylistNamed name: String) -> AddResult {
    result(song, LibraryStore.app.addSong(song.id, toPlaylistNamed: name))
  }

  private static func result(_ song: Song, _ addition: PlaylistAddition?) -> AddResult {
    guard let addition else { return .failed }
    if addition.added || addition.created { LibraryChanges.post() }
    return addition.added
      ? .added(song, playlist: addition.playlist.name, created: addition.created)
      : .alreadyThere(song, playlist: addition.playlist.name)
  }

  // MARK: - Playback

  /// Plays a playlist, album, artist, or song, as Siri's "Play …" does.
  /// False when there was nothing to play.
  public static func play(_ item: Item, shuffle: Bool) -> Bool {
    let selection: MediaSelection
    switch item {
    case .playlist(let id):
      let liked = LibraryStore.app.likedPlaylistId() == id
      selection = liked ? .liked(playlistId: id) : .playlist(id)
    case .album(let id): selection = .album(id)
    case .artist(let id): selection = .artist(id)
    case .song(let id): selection = .library(songId: id)
    case .library: selection = .library(songId: nil)
    case .liked:
      guard let id = LibraryStore.app.likedPlaylistId() else { return false }
      selection = .liked(playlistId: id)
    }
    SiriRequestLog.add("shortcut: \(selection.identifier) shuffle=\(shuffle)")
    return SiriPlayback.play(selection, shuffle: shuffle, repeatMode: .unknown)
  }

  /// Plays what's queued, or the last session (the app was closed), or
  /// shuffles the library when there's neither.
  public static func resume() -> Bool {
    SiriRequestLog.add("shortcut: resume")
    return SiriPlayback.play(.resume, shuffle: nil, repeatMode: .unknown)
  }

  /// False when nothing is loaded.
  public static func pause() -> Bool {
    guard !SynqPlayback.engine.tracks.isEmpty else { return false }
    SynqPlayback.engine.pause()
    return true
  }

  /// False at the end of the queue (repeat off), or when nothing is loaded.
  public static func next() -> Bool {
    SynqPlayback.engine.next()
  }

  /// Restarts the song after its first 3 seconds, else goes back one, as the
  /// lock screen's button does.
  public static func previous() -> Bool {
    SynqPlayback.engine.previous()
  }

  // MARK: - The library, for Shortcuts' pickers

  public struct Entry: Sendable, Equatable {
    public let id: Int
    public let name: String
    /// Artists, for albums and songs.
    public let detail: String?
  }

  /// Liked Songs, then the rest by name.
  nonisolated public static func playlists() -> [Entry] {
    let all = Library()?.playlists() ?? []
    return (all.filter(\.liked) + sorted(all.filter { !$0.liked }))
      .map { Entry(id: $0.id, name: $0.name, detail: nil) }
  }

  nonisolated public static func albums() -> [Entry] {
    sorted(Library()?.albums() ?? []).map { Entry(id: $0.id, name: $0.name, detail: $0.artists.nilIfEmpty) }
  }

  nonisolated public static func artists() -> [Entry] {
    sorted(Library()?.artists() ?? []).map { Entry(id: $0.id, name: $0.name, detail: nil) }
  }

  nonisolated public static func songs() -> [Entry] {
    (Library()?.songs().values.map { $0 } ?? [])
      .sorted { a, b in
        let order = a.title.localizedStandardCompare(b.title)
        return order == .orderedSame ? a.id < b.id : order == .orderedAscending
      }
      .map { Entry(id: $0.id, name: $0.title, detail: $0.artists.nilIfEmpty) }
  }

  nonisolated private static func sorted(_ items: [Library.Named]) -> [Library.Named] {
    items.sorted { a, b in
      let order = a.name.localizedStandardCompare(b.name)
      return order == .orderedSame ? a.id < b.id : order == .orderedAscending
    }
  }
}

extension String {
  fileprivate var nilIfEmpty: String? { isEmpty ? nil : self }
}

extension Array {
  subscript(safe index: Int) -> Element? {
    indices.contains(index) ? self[index] : nil
  }
}
