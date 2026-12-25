// SYNQ's App Intents: its actions in Shortcuts (and so on the Action Button
// and in automations), and the Siri phrases that work with no setup
// (`SynqShortcuts`). plugins/with-siri.cjs copies this file into the app
// target, since iOS reads App Intents' metadata from the app's own code; the
// work is in the SynqSiri pod (`HandsFree`), shared with SiriKit's intents.

import AppIntents
import Foundation
internal import SynqSiri
import UIKit

// MARK: - Library items

struct PlaylistEntity: AppEntity {
  static let typeDisplayRepresentation = TypeDisplayRepresentation(name: "Playlist")
  static let defaultQuery = PlaylistQuery()

  let id: Int
  let name: String

  var displayRepresentation: DisplayRepresentation {
    DisplayRepresentation(title: "\(name)", image: .init(systemName: "music.note.list"))
  }
}

struct PlaylistQuery: EntityStringQuery {
  func entities(for identifiers: [Int]) async throws -> [PlaylistEntity] {
    let wanted = Set(identifiers)
    return all().filter { wanted.contains($0.id) }
  }

  func entities(matching string: String) async throws -> [PlaylistEntity] {
    matching(string, in: all(), name: \.name)
  }

  func suggestedEntities() async throws -> [PlaylistEntity] {
    all()
  }

  private func all() -> [PlaylistEntity] {
    HandsFree.playlists().map { PlaylistEntity(id: $0.id, name: $0.name) }
  }
}

struct AlbumEntity: AppEntity {
  static let typeDisplayRepresentation = TypeDisplayRepresentation(name: "Album")
  static let defaultQuery = AlbumQuery()

  let id: Int
  let name: String
  let artists: String?

  var displayRepresentation: DisplayRepresentation {
    DisplayRepresentation(
      title: "\(name)", subtitle: artists.map { "\($0)" }, image: .init(systemName: "square.stack"))
  }
}

struct AlbumQuery: EntityStringQuery {
  func entities(for identifiers: [Int]) async throws -> [AlbumEntity] {
    let wanted = Set(identifiers)
    return all().filter { wanted.contains($0.id) }
  }

  func entities(matching string: String) async throws -> [AlbumEntity] {
    matching(string, in: all(), name: \.name)
  }

  func suggestedEntities() async throws -> [AlbumEntity] {
    all()
  }

  private func all() -> [AlbumEntity] {
    HandsFree.albums().map { AlbumEntity(id: $0.id, name: $0.name, artists: $0.detail) }
  }
}

struct ArtistEntity: AppEntity {
  static let typeDisplayRepresentation = TypeDisplayRepresentation(name: "Artist")
  static let defaultQuery = ArtistQuery()

  let id: Int
  let name: String

  var displayRepresentation: DisplayRepresentation {
    DisplayRepresentation(title: "\(name)", image: .init(systemName: "music.microphone"))
  }
}

struct ArtistQuery: EntityStringQuery {
  func entities(for identifiers: [Int]) async throws -> [ArtistEntity] {
    let wanted = Set(identifiers)
    return all().filter { wanted.contains($0.id) }
  }

  func entities(matching string: String) async throws -> [ArtistEntity] {
    matching(string, in: all(), name: \.name)
  }

  func suggestedEntities() async throws -> [ArtistEntity] {
    all()
  }

  private func all() -> [ArtistEntity] {
    HandsFree.artists().map { ArtistEntity(id: $0.id, name: $0.name) }
  }
}

struct SongEntity: AppEntity {
  static let typeDisplayRepresentation = TypeDisplayRepresentation(name: "Song")
  static let defaultQuery = SongQuery()

  let id: Int
  let title: String
  let artists: String?

  var displayRepresentation: DisplayRepresentation {
    DisplayRepresentation(
      title: "\(title)", subtitle: artists.map { "\($0)" }, image: .init(systemName: "music.note"))
  }
}

struct SongQuery: EntityStringQuery {
  func entities(for identifiers: [Int]) async throws -> [SongEntity] {
    let wanted = Set(identifiers)
    return all().filter { wanted.contains($0.id) }
  }

  func entities(matching string: String) async throws -> [SongEntity] {
    matching(string, in: all(), name: \.title)
  }

  func suggestedEntities() async throws -> [SongEntity] {
    all()
  }

  private func all() -> [SongEntity] {
    HandsFree.songs().map { SongEntity(id: $0.id, title: $0.name, artists: $0.detail) }
  }
}

/// Items whose name holds every word typed, ignoring case and accents.
private func matching<Entity>(_ string: String, in items: [Entity], name: KeyPath<Entity, String>) -> [Entity] {
  let words = string.split(separator: " ").map(String.init)
  return items.filter { item in
    words.allSatisfy { item[keyPath: name].range(of: $0, options: [.caseInsensitive, .diacriticInsensitive]) != nil }
  }
}

// MARK: - Playing

struct PlayPlaylistIntent: AudioPlaybackIntent {
  static let title: LocalizedStringResource = "Play Playlist"
  static let description = IntentDescription("Plays a playlist in SYNQ.")

  @Parameter(title: "Playlist")
  var playlist: PlaylistEntity

  @Parameter(title: "Shuffle", default: false)
  var shuffle: Bool

  static var parameterSummary: some ParameterSummary {
    Summary("Play \(\.$playlist)") { \.$shuffle }
  }

  @MainActor
  func perform() async throws -> some IntentResult & ProvidesDialog {
    try play(.playlist(playlist.id), shuffle: shuffle, name: playlist.name)
  }
}

struct PlayAlbumIntent: AudioPlaybackIntent {
  static let title: LocalizedStringResource = "Play Album"
  static let description = IntentDescription("Plays an album in SYNQ, in track order unless shuffled.")

  @Parameter(title: "Album")
  var album: AlbumEntity

  @Parameter(title: "Shuffle", default: false)
  var shuffle: Bool

  static var parameterSummary: some ParameterSummary {
    Summary("Play \(\.$album)") { \.$shuffle }
  }

  @MainActor
  func perform() async throws -> some IntentResult & ProvidesDialog {
    try play(.album(album.id), shuffle: shuffle, name: album.name)
  }
}

struct PlayArtistIntent: AudioPlaybackIntent {
  static let title: LocalizedStringResource = "Play Artist"
  static let description = IntentDescription("Plays an artist's songs in SYNQ.")

  @Parameter(title: "Artist")
  var artist: ArtistEntity

  @Parameter(title: "Shuffle", default: false)
  var shuffle: Bool

  static var parameterSummary: some ParameterSummary {
    Summary("Play \(\.$artist)") { \.$shuffle }
  }

  @MainActor
  func perform() async throws -> some IntentResult & ProvidesDialog {
    try play(.artist(artist.id), shuffle: shuffle, name: artist.name)
  }
}

struct PlaySongIntent: AudioPlaybackIntent {
  static let title: LocalizedStringResource = "Play Song"
  static let description = IntentDescription("Plays a song in SYNQ, then the rest of your songs.")

  @Parameter(title: "Song")
  var song: SongEntity

  @Parameter(title: "Shuffle", default: false)
  var shuffle: Bool

  static var parameterSummary: some ParameterSummary {
    Summary("Play \(\.$song)") { \.$shuffle }
  }

  @MainActor
  func perform() async throws -> some IntentResult & ProvidesDialog {
    try play(.song(song.id), shuffle: shuffle, name: song.title)
  }
}

/// "Play Playlist" can shuffle too, but a Siri phrase can't set that, so
/// shuffling has its own actions here and for Liked Songs.
struct ShufflePlaylistIntent: AudioPlaybackIntent {
  static let title: LocalizedStringResource = "Shuffle Playlist"
  static let description = IntentDescription("Shuffles a playlist in SYNQ.")

  @Parameter(title: "Playlist")
  var playlist: PlaylistEntity

  static var parameterSummary: some ParameterSummary {
    Summary("Shuffle \(\.$playlist)")
  }

  @MainActor
  func perform() async throws -> some IntentResult & ProvidesDialog {
    try play(.playlist(playlist.id), shuffle: true, name: playlist.name)
  }
}

struct PlayLikedSongsIntent: AudioPlaybackIntent {
  static let title: LocalizedStringResource = "Play Liked Songs"
  static let description = IntentDescription("Plays your Liked Songs in SYNQ.")

  @MainActor
  func perform() async throws -> some IntentResult & ProvidesDialog {
    try play(.liked, shuffle: false, name: "Liked Songs")
  }
}

struct ShuffleLikedSongsIntent: AudioPlaybackIntent {
  static let title: LocalizedStringResource = "Shuffle Liked Songs"
  static let description = IntentDescription("Shuffles your Liked Songs in SYNQ.")

  @MainActor
  func perform() async throws -> some IntentResult & ProvidesDialog {
    try play(.liked, shuffle: true, name: "Liked Songs")
  }
}

struct ShuffleAllIntent: AudioPlaybackIntent {
  static let title: LocalizedStringResource = "Shuffle All Songs"
  static let description = IntentDescription("Shuffles every song in SYNQ.")

  @MainActor
  func perform() async throws -> some IntentResult & ProvidesDialog {
    try play(.library, shuffle: true, name: nil)
  }
}

@MainActor
private func play(_ item: HandsFree.Item, shuffle: Bool, name: String?) throws -> some IntentResult & ProvidesDialog {
  guard HandsFree.play(item, shuffle: shuffle) else { throw HandsFreeError.nothingToPlay }
  let dialog: IntentDialog
  if let name {
    dialog = shuffle ? "Shuffling \(name)." : "Playing \(name)."
  } else {
    dialog = "Shuffling your songs."
  }
  return .result(dialog: dialog)
}

// MARK: - Transport

struct ResumeIntent: AudioPlaybackIntent {
  static let title: LocalizedStringResource = "Resume"
  static let description = IntentDescription(
    "Plays what SYNQ last played, from where it stopped. With nothing to resume, shuffles your songs.")

  @MainActor
  func perform() async throws -> some IntentResult {
    guard HandsFree.resume() else { throw HandsFreeError.nothingToPlay }
    return .result()
  }
}

struct PauseIntent: AudioPlaybackIntent {
  static let title: LocalizedStringResource = "Pause"
  static let description = IntentDescription("Pauses SYNQ.")

  @MainActor
  func perform() async throws -> some IntentResult {
    _ = HandsFree.pause()
    return .result()
  }
}

struct NextSongIntent: AudioPlaybackIntent {
  static let title: LocalizedStringResource = "Next Song"
  static let description = IntentDescription("Skips to the next song in SYNQ's queue.")

  @MainActor
  func perform() async throws -> some IntentResult {
    guard HandsFree.next() else { throw HandsFreeError.nothingNext }
    return .result()
  }
}

struct PreviousSongIntent: AudioPlaybackIntent {
  static let title: LocalizedStringResource = "Previous Song"
  static let description = IntentDescription(
    "Goes back to the previous song in SYNQ's queue, or to the start of this one once it's playing.")

  @MainActor
  func perform() async throws -> some IntentResult {
    guard HandsFree.previous() else { throw HandsFreeError.nothingPlaying }
    return .result()
  }
}

// MARK: - The song playing

struct LikeSongIntent: AppIntent {
  static let title: LocalizedStringResource = "Like Current Song"
  static let description = IntentDescription("Adds the song playing in SYNQ to Liked Songs.")

  @MainActor
  func perform() async throws -> some IntentResult & ProvidesDialog {
    try like(true)
  }
}

struct UnlikeSongIntent: AppIntent {
  static let title: LocalizedStringResource = "Unlike Current Song"
  static let description = IntentDescription("Removes the song playing in SYNQ from Liked Songs.")

  @MainActor
  func perform() async throws -> some IntentResult & ProvidesDialog {
    try like(false)
  }
}

@MainActor
private func like(_ liked: Bool) throws -> some IntentResult & ProvidesDialog {
  switch HandsFree.setCurrentSongLiked(liked) {
  case .done(let song, let liked):
    let dialog: IntentDialog =
      liked ? "Added \(song.title) to Liked Songs." : "Removed \(song.title) from Liked Songs."
    return .result(dialog: dialog)
  case .noSong:
    throw HandsFreeError.nothingPlaying
  case .failed:
    throw HandsFreeError.couldNotSave
  }
}

struct AddSongToPlaylistIntent: AppIntent {
  static let title: LocalizedStringResource = "Add Current Song to Playlist"
  static let description = IntentDescription("Adds the song playing in SYNQ to the end of a playlist.")

  @Parameter(title: "Playlist")
  var playlist: PlaylistEntity

  static var parameterSummary: some ParameterSummary {
    Summary("Add the current song to \(\.$playlist)")
  }

  @MainActor
  func perform() async throws -> some IntentResult & ProvidesDialog {
    switch HandsFree.addCurrentSong(toPlaylist: playlist.id) {
    case .added(let song, let name, _):
      return .result(dialog: "Added \(song.title) to \(name).")
    case .alreadyThere(let song, let name):
      return .result(dialog: "\(song.title) is already in \(name).")
    case .noSong:
      throw HandsFreeError.nothingPlaying
    case .failed:
      throw HandsFreeError.couldNotSave
    }
  }
}

enum HandsFreeError: Error, CustomLocalizedStringResourceConvertible {
  case nothingPlaying
  case nothingToPlay
  case nothingNext
  case couldNotSave

  var localizedStringResource: LocalizedStringResource {
    switch self {
    case .nothingPlaying: "Nothing is playing in SYNQ."
    case .nothingToPlay: "There's nothing to play."
    case .nothingNext: "That's the last song in the queue."
    case .couldNotSave: "SYNQ couldn't save that. Try again."
    }
  }
}

// MARK: - Siri phrases

/// Phrases Siri knows with no setup, also listed under SYNQ in Shortcuts and
/// Spotlight. Playing by name is SiriKit's ("Play Road Trip in SYNQ",
/// `INPlayMediaIntent`), and so are "I like this song" and "Add this to my
/// Road Trip playlist" while SYNQ plays (`INUpdateMediaAffinityIntent`,
/// `INAddMediaIntent`), which can also make a playlist that doesn't exist yet.
struct SynqShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: LikeSongIntent(),
      phrases: [
        "Like this song in \(.applicationName)",
        "Like this in \(.applicationName)",
        "Like the current song in \(.applicationName)",
        "I like this song in \(.applicationName)",
        "Add this song to my liked songs in \(.applicationName)",
        "\(.applicationName) like this song",
      ],
      shortTitle: "Like Song",
      systemImageName: "heart"
    )
    AppShortcut(
      intent: UnlikeSongIntent(),
      phrases: [
        "Unlike this song in \(.applicationName)",
        "Unlike this in \(.applicationName)",
        "Remove this song from my liked songs in \(.applicationName)",
      ],
      shortTitle: "Unlike Song",
      systemImageName: "heart.slash"
    )
    AppShortcut(
      intent: AddSongToPlaylistIntent(),
      phrases: [
        "Add this song to \(\.$playlist) in \(.applicationName)",
        "Add this to \(\.$playlist) in \(.applicationName)",
        "Add this song to my \(\.$playlist) playlist in \(.applicationName)",
        "Add this to my \(\.$playlist) playlist in \(.applicationName)",
        "Add this song to a playlist in \(.applicationName)",
      ],
      shortTitle: "Add to Playlist",
      systemImageName: "text.badge.plus"
    )
    AppShortcut(
      intent: PlayPlaylistIntent(),
      phrases: [
        "Play \(\.$playlist) in \(.applicationName)",
        "Play \(\.$playlist) on \(.applicationName)",
        "Play my \(\.$playlist) playlist in \(.applicationName)",
        "Play my \(\.$playlist) playlist on \(.applicationName)",
        "Play my \(.applicationName) playlist \(\.$playlist)",
        "Play a playlist in \(.applicationName)",
      ],
      shortTitle: "Play Playlist",
      systemImageName: "music.note.list"
    )
    // Siri matches phrases loosely, so without these "Shuffle my liked
    // songs" can land on "Shuffle my songs", which plays everything. "On" and
    // "using" are here because "in Sync" is easily heard as *NSYNC.
    AppShortcut(
      intent: ShuffleLikedSongsIntent(),
      phrases: [
        "Shuffle my liked songs in \(.applicationName)",
        "Shuffle my liked songs on \(.applicationName)",
        "Shuffle my liked songs with \(.applicationName)",
        "Shuffle my liked songs using \(.applicationName)",
        "Shuffle liked songs in \(.applicationName)",
        "Shuffle liked songs on \(.applicationName)",
        "Shuffle my favorites on \(.applicationName)",
      ],
      shortTitle: "Shuffle Liked Songs",
      systemImageName: "shuffle"
    )
    AppShortcut(
      intent: PlayLikedSongsIntent(),
      phrases: [
        "Play my liked songs in \(.applicationName)",
        "Play my liked songs on \(.applicationName)",
        "Play my liked songs with \(.applicationName)",
        "Play my liked songs using \(.applicationName)",
        "Play liked songs in \(.applicationName)",
        "Play liked songs on \(.applicationName)",
        "Play my favorites on \(.applicationName)",
      ],
      shortTitle: "Play Liked Songs",
      systemImageName: "heart.fill"
    )
    AppShortcut(
      intent: ShufflePlaylistIntent(),
      phrases: [
        "Shuffle \(\.$playlist) in \(.applicationName)",
        "Shuffle \(\.$playlist) on \(.applicationName)",
        "Shuffle my \(\.$playlist) playlist in \(.applicationName)",
        "Shuffle my \(.applicationName) playlist \(\.$playlist)",
      ],
      shortTitle: "Shuffle Playlist",
      systemImageName: "shuffle"
    )
    AppShortcut(
      intent: ShuffleAllIntent(),
      phrases: [
        "Shuffle \(.applicationName)",
        "Shuffle my music in \(.applicationName)",
        "Shuffle all songs in \(.applicationName)",
        "Shuffle my songs in \(.applicationName)",
        "Shuffle my music on \(.applicationName)",
        "Shuffle all songs on \(.applicationName)",
        "Shuffle my songs on \(.applicationName)",
      ],
      shortTitle: "Shuffle All",
      systemImageName: "shuffle"
    )
    AppShortcut(
      intent: ResumeIntent(),
      phrases: [
        "Resume \(.applicationName)",
        "Resume my music in \(.applicationName)",
        "Resume my music on \(.applicationName)",
        "Continue playing in \(.applicationName)",
      ],
      shortTitle: "Resume",
      systemImageName: "play.fill"
    )
  }
}

/// Teaches Siri the library's playlist names for the phrases above. Called at
/// launch and whenever the app leaves the screen (the AppDelegate, through
/// plugins/with-siri.cjs), which covers playlists made or renamed in the app.
enum SynqShortcutsUpdater {
  @MainActor private static var observer: NSObjectProtocol?

  @MainActor
  static func start() {
    SynqShortcuts.updateAppShortcutParameters()
    guard observer == nil else { return }
    observer = NotificationCenter.default.addObserver(
      forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main
    ) { _ in
      SynqShortcuts.updateAppShortcutParameters()
    }
  }
}
