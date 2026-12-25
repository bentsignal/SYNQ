import Foundation

#if canImport(SynqLibrary)
  import SynqLibrary
#else
  import SynqLibraryStore
#endif

/// What Siri heard someone ask to play, before the library is searched. Siri
/// doesn't pass the words along: it sorts them into fields, and not always
/// the right ones, so this puts the request back together. No Intents here,
/// so it builds and tests on macOS (`Package.swift`).
enum SpokenRequest: Equatable {
  /// Nothing named: "Play SYNQ", "shuffle music".
  case nothing
  /// A playlist, but Siri lost which: "Play my SYNQ playlist Best Of Vices
  /// V1" can arrive with everything after "playlist" missing.
  case unnamedPlaylist
  case library
  case liked
  /// Names to look for, best first: as Siri heard it ("road trip in sync"),
  /// then without the app's name ("road trip").
  case named([String])

  /// - Parameters:
  ///   - name: What to play, as Siri heard it.
  ///   - mine: Siri heard "my" (`INMediaReference.my`).
  ///   - recommended: Siri heard "liked", "I like", or "favorite"
  ///     (`INMediaSortOrder.recommended`).
  ///   - playlist: Siri heard "playlist" (`INMediaItemType.playlist`), or only
  ///     "my", which leaves a name it lost.
  init(name: String?, mine: Bool = false, recommended: Bool = false, playlist: Bool = false) {
    let key = name.map(Names.spoken) ?? ""
    let rest = Self.withoutAppName(key)
    // "My liked songs" arrives as those two fields, never as a name: the
    // name is empty, or the app's ("in Sync"), which Siri takes for a title.
    if mine, recommended, rest.isEmpty || Self.libraryNames.contains(rest) {
      self = .liked
    } else if Names.likedSongs.contains(rest) {
      self = .liked
    } else if rest.isEmpty {
      self = playlist ? .unnamedPlaylist : .nothing
    } else if Self.libraryNames.contains(rest) {
      self = .library
    } else {
      self = .named(rest == key ? [key] : [key, rest])
    }
  }

  /// Whether a name is only the app's, or what "in Sync" is misheard as. The
  /// band is a real answer too, so the library is checked for it first.
  static func isMisheardAppName(_ name: String) -> Bool {
    misheardNames.contains(Names.spoken(name))
  }

  private static let libraryNames: Set<String> = [
    "music", "my music", "library", "my library", "songs", "my songs", "all songs",
    "all my songs", "all music", "all my music", "everything", "anything", "something",
    "some music",
  ]

  /// SYNQ however Siri spells it, SYNQ Dev included.
  private static let appNames: Set<String> = ["synq", "sync", "synq dev", "sync dev"]
  /// "In Sync", heard as the band *NSYNC.
  private static let misheardNames: Set<String> = ["nsync", "n sync", "nsync dev", "n sync dev"]
  /// The words before the app's name. "In Sync" is also heard as "and sync".
  private static let joiners: Set<String> = ["in", "on", "with", "using", "from", "and"]

  /// `key` without the app's name at its end: "road trip in sync" is "road
  /// trip", "in sync dev" is nothing. A plain "sync" only counts after a
  /// joining word, so a title that ends in it ("Out of Sync") is left alone.
  private static func withoutAppName(_ key: String) -> String {
    if appNames.contains(key) || misheardNames.contains(key) { return "" }
    let words = key.split(separator: " ").map(String.init)
    for count in [3, 2, 1] where words.count > count {
      let last = words.suffix(count).joined(separator: " ")
      var before = Array(words.dropLast(count))
      let joined = before.last.map(joiners.contains) ?? false
      guard misheardNames.contains(last) || (appNames.contains(last) && joined) else { continue }
      if joined { before.removeLast() }
      return before.joined(separator: " ")
    }
    return key
  }
}
