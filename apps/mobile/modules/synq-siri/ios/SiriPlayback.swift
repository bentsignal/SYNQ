import Foundation
import Intents
import SynqAudio

/// Starts what a Siri request asked for, natively: Siri can launch the app in
/// the background, where React Native hasn't started. The queue goes to the
/// shared engine, and the session JavaScript needs to take it over goes with
/// it (`takeExternalPlay` in `@synq/audio`, read by
/// `features/player/external-play.ts`).
@MainActor
enum SiriPlayback {
  /// Entry keys native code makes. JavaScript's are `<song>.<base36>`, which
  /// is lowercase, so the capital S keeps the two apart.
  private static var lastKey = 0

  /// Plays `selection`. False when there was nothing to play.
  static func play(_ selection: MediaSelection, shuffle: Bool?, repeatMode: INPlaybackRepeatMode) -> Bool {
    let stored = PlayerSession.stored()
    let repeatChoice: String
    switch repeatMode {
    case .none: repeatChoice = "off"
    case .all: repeatChoice = "all"
    case .one: repeatChoice = "one"
    default: repeatChoice = stored?.repeatMode ?? "off"
    }

    if selection == .resume, shuffle == nil, SynqPlayback.resume() { return true }
    guard let library = Library() else { return false }
    let songs = library.songs()

    let session: PlayerSession?
    var chosenSongId: Int?
    switch selection {
    case .resume:
      // Nothing queued yet (a cold launch): the stored session, else the library.
      if var resumed = stored?.keeping({ songs[$0] != nil }) {
        resumed.repeatMode = repeatChoice
        session = resumed
      } else {
        session = fresh(library.librarySongIds(), start: nil, shuffle: true, selection: .library(songId: nil), repeatMode: repeatChoice)
      }
    case .library(let songId):
      let ids = library.librarySongIds()
      chosenSongId = songId
      session = fresh(
        ids, start: songId.flatMap { ids.firstIndex(of: $0) },
        shuffle: shuffle ?? (songId == nil ? true : stored?.shuffle ?? false),
        selection: selection, repeatMode: repeatChoice)
    case .liked(let id), .playlist(let id):
      session = fresh(library.playlistSongIds(id), start: nil, shuffle: shuffle ?? false, selection: selection, repeatMode: repeatChoice)
    case .album(let id):
      session = fresh(library.albumSongIds(id), start: nil, shuffle: shuffle ?? false, selection: selection, repeatMode: repeatChoice)
    case .artist(let id):
      session = fresh(library.artistSongIds(id), start: nil, shuffle: shuffle ?? false, selection: selection, repeatMode: repeatChoice)
    }

    guard let session = session?.keeping({ songs[$0] != nil }) else { return false }
    let keys = session.songIds.map { songId -> String in
      lastKey += 1
      return "\(songId).S\(lastKey)"
    }
    let tracks = zip(session.songIds, keys).compactMap { songId, key in
      songs[songId].map { Library.track($0, key: key) }
    }
    guard tracks.count == keys.count else { return false }

    var handoff: [String: Any] = ["session": session.json, "keys": keys, "resumed": selection == .resume]
    if let chosenSongId { handoff["chosenSongId"] = chosenSongId }
    guard let data = try? JSONSerialization.data(withJSONObject: handoff),
      let json = String(data: data, encoding: .utf8)
    else { return false }

    SynqPlayback.playExternally(
      tracks,
      startIndex: session.index,
      positionMs: session.positionMs,
      repeatMode: session.repeatMode,
      handoff: json
    )
    return true
  }

  private static func fresh(
    _ songIds: [Int], start: Int?, shuffle: Bool, selection: MediaSelection, repeatMode: String
  ) -> PlayerSession? {
    guard !songIds.isEmpty else { return nil }
    return PlayerSession.playing(songIds, start: start, shuffle: shuffle, source: selection.source, repeatMode: repeatMode)
  }
}
