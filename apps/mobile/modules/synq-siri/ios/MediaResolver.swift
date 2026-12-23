import Foundation
import Intents
import SynqLibrary

/// A Siri request matched against the library.
struct MediaMatch {
  let selection: MediaSelection
  let title: String
  let type: INMediaItemType

  var mediaItem: INMediaItem {
    INMediaItem(identifier: selection.identifier, title: title, type: type, artwork: nil)
  }
}

/// Finds what a spoken request means in the library. Names are compared
/// loosely (case, accents, punctuation, a leading "the"); the closest match
/// wins, and a request of one kind that finds nothing tries the others, since
/// Siri often guesses the kind wrong for a library of the person's own files.
enum MediaResolver {
  private static let resume = MediaMatch(selection: .resume, title: "Music", type: .music)

  static func resolve(_ search: INMediaSearch?, in library: Library) -> MediaMatch? {
    guard let search, search.reference != .currentlyPlaying else { return resume }
    let type = search.mediaType
    let name = search.mediaName ?? (type == .album ? search.albumName : nil)
    var artist = search.artistName
    // "In Sync" heard as the band, whose songs aren't in the library.
    if let heard = artist, SpokenRequest.isMisheardAppName(heard), exact(heard, in: library.artists(), as: .artist) == nil {
      artist = nil
    }

    let request = SpokenRequest(
      name: name, mine: search.reference == .my, recommended: search.sortOrder == .recommended)
    switch request {
    case .liked:
      return library.playlists().first(where: \.liked).map {
        MediaMatch(selection: .liked(playlistId: $0.id), title: $0.name, type: .playlist)
      }
    case .library:
      return MediaMatch(selection: .library(songId: nil), title: "Library", type: .music)
    case .nothing:
      // Someone who has *NSYNC's songs can ask for them.
      if let name, SpokenRequest.isMisheardAppName(name),
        let match = exact(name, in: library.artists(), as: .artist)
      {
        return match
      }
      // "Play <artist>" can arrive with only the artist.
      if let artist, let match = best(artist, in: library.artists(), as: .artist) { return match }
      return resume
    case .named(let names):
      for name in names.dropLast() {
        // Heard with what may be the app's name: only something called
        // exactly that ("Stay in Sync") means it isn't.
        if let match = match(name, type: type, artist: artist, in: library), score(match.title, name) == 3 {
          return match
        }
      }
      return names.last.flatMap { match($0, type: type, artist: artist, in: library) }
    }
  }

  private static func match(_ name: String, type: INMediaItemType, artist: String?, in library: Library) -> MediaMatch? {
    let playlists = library.playlists()
    switch type {
    case .song:
      if let match = song(name, artist: artist, in: library) { return match }
    case .album:
      if let match = best(name, in: filtered(library.albums(), artist: artist), as: .album) { return match }
    case .artist:
      if let match = best(name, in: library.artists(), as: .artist) { return match }
    case .playlist:
      if let match = best(name, in: playlists, as: .playlist) { return match }
    default:
      break
    }

    // Anything: the closest name across every kind, playlists first on a tie.
    let candidates = [
      best(name, in: playlists, as: .playlist),
      best(name, in: filtered(library.albums(), artist: artist), as: .album),
      best(name, in: library.artists(), as: .artist),
      song(name, artist: artist, in: library),
    ].compactMap { $0 }
    let key = normalized(name)
    return candidates.max { score($0.title, key) < score($1.title, key) }
  }

  private static func exact(_ name: String, in items: [Library.Named], as type: INMediaItemType) -> MediaMatch? {
    best(name, in: items, as: type).flatMap { score($0.title, normalized(name)) == 3 ? $0 : nil }
  }

  static func song(_ name: String, artist: String?, in library: Library) -> MediaMatch? {
    let songs = library.songs().values.filter { song in
      guard let artist else { return true }
      return score(song.artists, normalized(artist)) > 0
    }
    let key = normalized(name)
    let found = songs
      .map { (song: $0, score: score($0.title, key)) }
      .filter { $0.score > 0 }
      .max { a, b in a.score != b.score ? a.score < b.score : a.song.title.count > b.song.title.count }
    return found.map {
      MediaMatch(selection: .library(songId: $0.song.id), title: $0.song.title, type: .song)
    }
  }

  private static func filtered(_ albums: [Library.Named], artist: String?) -> [Library.Named] {
    guard let artist else { return albums }
    let matching = albums.filter { score($0.artists, normalized(artist)) > 0 }
    return matching.isEmpty ? albums : matching
  }

  private static func best(_ name: String, in items: [Library.Named], as type: INMediaItemType) -> MediaMatch? {
    let key = normalized(name)
    let found = items
      .map { (item: $0, score: score($0.name, key)) }
      .filter { $0.score > 0 }
      .max { a, b in a.score != b.score ? a.score < b.score : a.item.name.count > b.item.name.count }
    guard let item = found?.item else { return nil }
    let selection: MediaSelection
    switch type {
    case .playlist: selection = item.liked ? .liked(playlistId: item.id) : .playlist(item.id)
    case .album: selection = .album(item.id)
    default: selection = .artist(item.id)
    }
    return MediaMatch(selection: selection, title: item.name, type: type)
  }

  static func score(_ candidate: String, _ key: String) -> Int {
    Names.score(candidate, key)
  }

  static func normalized(_ text: String) -> String {
    Names.spoken(text)
  }
}
