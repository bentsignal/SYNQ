import Foundation

#if canImport(SynqLibrary)
  import SynqLibrary
#else
  import SynqLibraryStore
#endif

/// The words Siri takes out of a name because they mean something to it:
/// "Best Of Vices V1" arrives as the name "vices V1" sorted by best, "Sad
/// Songs" as the mood Sad with no name at all. This puts them back by asking
/// it the other way around: whether a playlist's name is what Siri heard plus
/// words those fields stand for. No Intents here (see `SpokenRequest`).
struct SpokenHints: Equatable {
  /// SiriKit's `INMediaSortOrder`.
  enum Sort {
    case newest, oldest, best, worst, popular, unpopular, trending, recommended

    fileprivate var words: Set<String> {
      switch self {
      case .newest: return ["new", "newest", "newer", "latest", "recent", "recently", "added"]
      case .oldest: return ["old", "older", "oldest", "earliest", "first"]
      case .best: return ["best", "greatest", "finest", "top"]
      case .worst: return ["worst"]
      case .popular: return ["popular", "top", "hit", "hits", "biggest", "most", "played", "best", "greatest"]
      case .unpopular: return ["unpopular", "least", "played"]
      case .trending: return ["trending", "hot", "hottest", "top"]
      case .recommended:
        return [
          "liked", "likes", "like", "love", "loved", "favorite", "favorites", "favourite", "favourites",
          "recommended", "you",
        ]
      }
    }
  }

  /// Words that carry no meaning of their own, so Siri's fields don't say
  /// whether they were spoken.
  private static let fillers: Set<String> = [
    "a", "an", "the", "of", "and", "my", "i", "for", "from", "in", "all", "time", "music", "song", "songs",
    "track", "tracks", "tunes", "hits", "playlist", "album",
  ]

  /// Genres and moods, as Siri names them.
  let topics: [String]
  private let evidence: Set<String>

  /// - Parameter years: The release years asked for: 1990...1999 for "90s".
  init(sort: Sort? = nil, topics: [String] = [], years: ClosedRange<Int>? = nil) {
    self.topics = topics.map(Names.spoken).filter { !$0.isEmpty }
    var words = sort?.words ?? []
    for topic in self.topics { words.formUnion(topic.split(separator: " ").map(String.init)) }
    if let years {
      if years.count == 1 {
        words.insert(String(years.lowerBound))
      } else if years.count == 10, years.lowerBound % 10 == 0 {
        let decade = years.lowerBound % 100
        words.formUnion(["\(years.lowerBound)s", decade == 0 ? "00s" : "\(decade)s"])
      }
    }
    evidence = words
  }

  var isEmpty: Bool { evidence.isEmpty }

  /// How sure it is that `candidate` was the name spoken when Siri passed on
  /// only `heard` (which may be empty): 0 when it wasn't, higher for each word
  /// the fields account for.
  func score(_ candidate: String, heard: String) -> Int {
    var words = Names.spoken(candidate).split(separator: " ").map(String.init)
    let name = Names.spoken(heard).split(separator: " ").map(String.init)
    if !name.isEmpty {
      guard words.count > name.count,
        let start = (0...(words.count - name.count)).first(where: { Array(words[$0..<($0 + name.count)]) == name })
      else { return 0 }
      words.removeSubrange(start..<(start + name.count))
    }
    let explained = words.filter(evidence.contains)
    guard !explained.isEmpty, words.allSatisfy({ evidence.contains($0) || Self.fillers.contains($0) }) else { return 0 }
    return explained.count
  }
}
