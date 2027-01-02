import Foundation
import Intents
import SynqAudio
import SynqLibrary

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

  /// Plays `asked`. False when there was nothing to play.
  static func play(_ asked: MediaSelection, shuffle: Bool?, repeatMode: INPlaybackRepeatMode) -> Bool {
    let selection = asked.shuffled(shuffle)
    if selection == .resume, SynqPlayback.resume() { return true }

    guard let library = Library() else { return false }
    let songs = library.songs()
    let session = PlayerSession.requested(
      selection,
      shuffle: shuffle,
      repeatMode: repeatChoice(repeatMode),
      stored: PlayerSession.stored(),
      songIds: library.songIds,
      exists: { songs[$0] != nil }
    )
    guard let session else { return false }
    let keys = session.songIds.map { songId -> String in
      lastKey += 1
      return "\(songId).S\(lastKey)"
    }
    let tracks = zip(session.songIds, keys).compactMap { songId, key in
      songs[songId].map { Library.track($0, key: key) }
    }
    guard tracks.count == keys.count else { return false }

    var handoff: [String: Any] = ["session": session.json, "keys": keys, "resumed": selection == .resume]
    if case .library(let chosenSongId?) = selection { handoff["chosenSongId"] = chosenSongId }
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

  /// The player's repeat mode for Siri's; nil when the request didn't say.
  private static func repeatChoice(_ mode: INPlaybackRepeatMode) -> String? {
    switch mode {
    case .none: return "off"
    case .all: return "all"
    case .one: return "one"
    default: return nil
    }
  }
}

extension PlayerSession {
  /// The session JavaScript last stored, if any.
  static func stored() -> PlayerSession? {
    SessionStore.read().map(decoded)
  }
}

extension Library {
  /// The songs a selection plays, in its own order.
  fileprivate func songIds(_ selection: MediaSelection) -> [Int] {
    switch selection {
    case .resume, .library: return librarySongIds()
    case .liked(let id), .playlist(let id): return playlistSongIds(id)
    case .album(let id): return albumSongIds(id)
    case .artist(let id): return artistSongIds(id)
    }
  }
}
