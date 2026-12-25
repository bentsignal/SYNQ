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

/// What to answer a Siri request with.
enum MediaAnswer {
  case play(MediaMatch)
  /// Siri asks which of these.
  case ask([MediaMatch])
  case nothing

  /// What to play without asking.
  var match: MediaMatch? {
    if case .play(let match) = self { return match }
    return nil
  }
}

/// Finds what a spoken request means in the library. Names are compared
/// loosely (case, accents, punctuation, a leading "the"); the closest match
/// wins, and a request of one kind that finds nothing tries the others, since
/// Siri often guesses the kind wrong for a library of the person's own files.
enum MediaResolver {
  private static let resume = MediaMatch(selection: .resume, title: "Music", type: .music)

  static func resolve(_ search: INMediaSearch?, shuffle: Bool? = nil, in library: Library) -> MediaAnswer {
    guard let search, search.reference != .currentlyPlaying else { return .play(resume) }
    // "My" and nothing else is a name Siri lost: "my music" has a kind.
    let onlyMy = search.reference == .my && search.mediaType == .unknown && shuffle != true
    let request = SpokenRequest(
      name: name(search), mine: search.reference == .my, recommended: search.sortOrder == .recommended,
      playlist: search.mediaType == .playlist || onlyMy)
    if let match = restored(request, hints: hints(search), type: search.mediaType, in: library) {
      return .play(match)
    }
    if request == .unnamedPlaylist {
      // Better to ask than to play the wrong thing.
      let playlists = library.playlists()
        .sorted { a, b in
          a.liked != b.liked ? a.liked : a.name.localizedStandardCompare(b.name) == .orderedAscending
        }
        .map(playlist)
      return playlists.count > 1 ? .ask(playlists) : .play(playlists.first ?? resume)
    }
    return find(request, search, in: library).map(MediaAnswer.play) ?? .nothing
  }

  private static func name(_ search: INMediaSearch) -> String? {
    search.mediaName ?? (search.mediaType == .album ? search.albumName : nil)
  }

  private static func playlist(_ item: Library.Named) -> MediaMatch {
    MediaMatch(
      selection: item.liked ? .liked(playlistId: item.id) : .playlist(item.id), title: item.name, type: .playlist)
  }

  private static func find(_ request: SpokenRequest, _ search: INMediaSearch, in library: Library) -> MediaMatch? {
    let type = search.mediaType
    let name = Self.name(search)
    var artist = search.artistName
    // "In Sync" heard as the band, whose songs aren't in the library.
    if let heard = artist, SpokenRequest.isMisheardAppName(heard), exact(heard, in: library.artists(), as: .artist) == nil {
      artist = nil
    }

    switch request {
    case .liked:
      return library.playlists().first(where: \.liked).map(playlist)
    case .library:
      return MediaMatch(selection: .library(songId: nil), title: "Library", type: .music)
    case .nothing, .unnamedPlaylist:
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

  /// What Siri's other fields say was in the name (`SpokenHints`).
  private static func hints(_ search: INMediaSearch) -> SpokenHints {
    let sort: SpokenHints.Sort?
    switch search.sortOrder {
    case .newest: sort = .newest
    case .oldest: sort = .oldest
    case .best: sort = .best
    case .worst: sort = .worst
    case .popular: sort = .popular
    case .unpopular: sort = .unpopular
    case .trending: sort = .trending
    case .recommended: sort = .recommended
    default: sort = nil
    }
    let start = search.releaseDate?.startDateComponents?.year
    let end = search.releaseDate?.endDateComponents?.year ?? start
    return SpokenHints(
      sort: sort, topics: (search.genreNames ?? []) + (search.moodNames ?? []),
      years: start.flatMap { start in end.flatMap { $0 >= start ? start...$0 : nil } })
  }

  /// The thing whose whole name was said, some of it now in other fields:
  /// "Best Of Vices V1", which would otherwise lose to the album Vices V1.
  private static func restored(
    _ request: SpokenRequest, hints: SpokenHints, type: INMediaItemType, in library: Library
  ) -> MediaMatch? {
    guard !hints.isEmpty else { return nil }
    let heard: [String]
    switch request {
    case .liked: return nil
    case .named(let names): heard = names
    case .nothing, .unnamedPlaylist, .library: heard = [""]
    }
    var kinds: [(type: INMediaItemType, items: [Library.Named])] = [
      (.playlist, library.playlists()), (.album, library.albums()),
    ]
    // With no name at all, a song or an artist called "New" isn't what
    // "new music" means.
    if heard != [""] {
      kinds.append((.artist, library.artists()))
      kinds.append((.song, library.songs().values.map { Library.Named(id: $0.id, name: $0.title) }))
    }
    if let asked = kinds.firstIndex(where: { $0.type == type }) { kinds.insert(kinds.remove(at: asked), at: 0) }

    var found: (match: MediaMatch, score: Int)?
    for name in heard {
      for kind in kinds {
        for item in kind.items {
          let score = hints.score(item.name, heard: name)
          if score > found?.score ?? 0 { found = (named(item, as: kind.type), score) }
        }
      }
    }
    if let found { return found.match }

    // "Play my rock playlist", for one called Rock Classics.
    guard heard == [""] else { return nil }
    return hints.topics.lazy.compactMap { best($0, in: library.playlists(), as: .playlist) }.first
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
    return found.map { named($0.item, as: type) }
  }

  private static func named(_ item: Library.Named, as type: INMediaItemType) -> MediaMatch {
    let selection: MediaSelection
    switch type {
    case .playlist: return playlist(item)
    case .album: selection = .album(item.id)
    case .song: selection = .library(songId: item.id)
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
