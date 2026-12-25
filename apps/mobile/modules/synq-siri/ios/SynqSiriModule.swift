import ExpoModulesCore
import Intents

/// Development only: runs requests through the same handlers as Siri, since a
/// simulator can't speak to Siri (`synqDev.siri`).
public final class SynqSiriModule: Module {
  public func definition() -> ModuleDefinition {
    Name("SynqSiri")

    // `liked`: "my liked songs", which Siri sends as fields and never as a name.
    AsyncFunction("simulate") { (type: String, name: String?, artist: String?, shuffle: Bool?, liked: Bool) -> String? in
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
        ? nil : INMediaSearch(mediaType: mediaType, sortOrder: liked ? .recommended : .unknown, mediaName: name,
          artistName: artist, albumName: nil, genreNames: nil, moodNames: nil, releaseDate: nil,
          reference: liked ? .my : .unknown, mediaIdentifier: nil)
      return MainActor.assumeIsolated {
        guard let library = Library(), let match = MediaResolver.resolve(search, shuffle: shuffle, in: library).match else { return nil }
        let played = SiriPlayback.play(match.selection, shuffle: shuffle, repeatMode: .unknown)
        return played ? match.selection.shuffled(shuffle).identifier : nil
      }
    }.runOnQueue(.main)

    // "I like this song" / "I don't like this song" (`song`: a song named instead).
    AsyncFunction("simulateLike") { (liked: Bool, song: String?, promise: Promise) in
      let intent = INUpdateMediaAffinityIntent(
        mediaItems: nil,
        mediaSearch: Self.songSearch(song),
        affinityType: liked ? .like : .dislike
      )
      let handler = MediaAffinityHandler()
      handler.resolveMediaItems(for: intent) { items in
        let resolved = items.map { $0.description }
        handler.handle(intent: intent) { response in
          promise.resolve(["resolved": resolved, "code": response.code.rawValue])
        }
      }
    }

    // "Add this to my <playlist> playlist".
    AsyncFunction("simulateAdd") { (playlist: String?, song: String?, promise: Promise) in
      let intent = INAddMediaIntent(
        mediaItems: nil,
        mediaSearch: Self.songSearch(song),
        mediaDestination: playlist.map { INMediaDestination.playlist($0) }
      )
      let handler = AddMediaHandler()
      handler.resolveMediaDestination(for: intent) { destination in
        handler.handle(intent: intent) { response in
          promise.resolve(["destination": destination.description, "code": response.code.rawValue])
        }
      }
    }

    // The App Intents' actions (`app/SynqAppIntents.swift`) without Shortcuts.
    AsyncFunction("handsFree") { (action: String, value: String?) -> String in
      MainActor.assumeIsolated {
        switch action {
        case "like": return String(describing: HandsFree.setCurrentSongLiked(true))
        case "unlike": return String(describing: HandsFree.setCurrentSongLiked(false))
        case "add": return String(describing: HandsFree.addCurrentSong(toPlaylistNamed: value ?? ""))
        case "resume": return String(HandsFree.resume())
        case "pause": return String(HandsFree.pause())
        case "next": return String(HandsFree.next())
        case "previous": return String(HandsFree.previous())
        case "shuffle": return String(HandsFree.play(.library, shuffle: true))
        case "liked": return String(HandsFree.play(.liked, shuffle: value == "shuffle"))
        case "current": return String(describing: HandsFree.currentSong())
        default: return "unknown action \(action)"
        }
      }
    }.runOnQueue(.main)
  }

  private static func songSearch(_ name: String?) -> INMediaSearch {
    INMediaSearch(
      mediaType: .song, sortOrder: .unknown, mediaName: name, artistName: nil, albumName: nil, genreNames: nil,
      moodNames: nil, releaseDate: nil, reference: name == nil ? .currentlyPlaying : .unknown, mediaIdentifier: nil)
  }
}
