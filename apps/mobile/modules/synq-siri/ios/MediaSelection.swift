import Foundation

/// What a Siri request plays, carried from resolving the intent to handling it
/// as the media item's identifier.
enum MediaSelection: Equatable {
  /// Whatever was playing (or the stored session), from where it was.
  case resume
  /// The whole library, from a song or shuffled.
  case library(songId: Int?)
  case liked(playlistId: Int)
  case playlist(Int)
  case album(Int)
  case artist(Int)

  var identifier: String {
    switch self {
    case .resume: return "resume"
    case .library(let songId): return songId.map { "song:\($0)" } ?? "library"
    case .liked(let id): return "liked:\(id)"
    case .playlist(let id): return "playlist:\(id)"
    case .album(let id): return "album:\(id)"
    case .artist(let id): return "artist:\(id)"
    }
  }

  init?(identifier: String) {
    if identifier == "resume" { self = .resume; return }
    if identifier == "library" { self = .library(songId: nil); return }
    let parts = identifier.split(separator: ":", maxSplits: 1).map(String.init)
    guard parts.count == 2, let id = Int(parts[1]) else { return nil }
    switch parts[0] {
    case "song": self = .library(songId: id)
    case "liked": self = .liked(playlistId: id)
    case "playlist": self = .playlist(id)
    case "album": self = .album(id)
    case "artist": self = .artist(id)
    default: return nil
    }
  }

  /// The player's `PlaybackSource` (`features/player/types.ts`).
  var source: [String: Any] {
    switch self {
    case .resume, .library: return ["kind": "library"]
    case .liked: return ["kind": "liked"]
    case .playlist(let id): return ["kind": "playlist", "id": id]
    case .album(let id): return ["kind": "album", "id": id]
    case .artist(let id): return ["kind": "artist", "id": id]
    }
  }

  /// What to play once `shuffle` is known. "Shuffle SYNQ" and "shuffle music"
  /// name nothing, which alone means resume, but there's no shuffling what
  /// was already playing: shuffled, they mean the whole library, as the
  /// Shuffle All Songs shortcut does.
  func shuffled(_ shuffle: Bool?) -> MediaSelection {
    self == .resume && shuffle == true ? .library(songId: nil) : self
  }
}
