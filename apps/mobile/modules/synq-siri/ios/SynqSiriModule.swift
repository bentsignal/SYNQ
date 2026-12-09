import ExpoModulesCore
import Intents

/// Development only: runs a request through the same resolving and playback
/// as Siri, since a simulator can't speak to Siri
/// (`synqDev.siri.play(...)`).
public final class SynqSiriModule: Module {
  public func definition() -> ModuleDefinition {
    Name("SynqSiri")

    AsyncFunction("simulate") { (type: String, name: String?, artist: String?, shuffle: Bool?) -> String? in
      let mediaType: INMediaItemType
      switch type {
      case "song": mediaType = .song
      case "album": mediaType = .album
      case "artist": mediaType = .artist
      case "playlist": mediaType = .playlist
      case "music": mediaType = .music
      default: mediaType = .unknown
      }
      let search =
        type == "resume"
        ? nil : INMediaSearch(mediaType: mediaType, sortOrder: .unknown, mediaName: name, artistName: artist,
          albumName: nil, genreNames: nil, moodNames: nil, releaseDate: nil, reference: .unknown, mediaIdentifier: nil)
      return MainActor.assumeIsolated {
        guard let library = Library(), let match = MediaResolver.resolve(search, in: library) else { return nil }
        let played = SiriPlayback.play(match.selection, shuffle: shuffle, repeatMode: .unknown)
        return played ? match.selection.identifier : nil
      }
    }.runOnQueue(.main)
  }
}
