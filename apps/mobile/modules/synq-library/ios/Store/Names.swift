import Foundation

/// Names as `@synq/db` compares them (`packages/db/src/library/text.ts`), and
/// the looser comparison spoken requests need.
public enum Names {
  /// `cleanName`: NFC, trimmed, runs of whitespace as one space.
  public static func clean(_ name: String) -> String {
    name.precomposedStringWithCanonicalMapping
      .split(whereSeparator: { $0.isWhitespace })
      .joined(separator: " ")
  }

  /// `nameKey`: what two names share when they count as the same, ignoring
  /// case and spacing around commas. Playlist names are unique by it.
  public static func key(_ name: String) -> String {
    clean(name)
      .replacingOccurrences(of: #"\s*,\s*"#, with: ", ", options: .regularExpression)
      .lowercased()
  }

  /// For matching what someone said: case, accents, punctuation, "&" against
  /// "and", and a leading "the" don't matter.
  public static func spoken(_ text: String) -> String {
    let folded = text.folding(options: [.caseInsensitive, .diacriticInsensitive, .widthInsensitive], locale: nil)
      .lowercased()
      .replacingOccurrences(of: "&", with: " and ")
    let spaced = String(folded.map { (character: Character) -> Character in
      character.isLetter || character.isNumber ? character : " "
    })
    let words: [String] = spaced.split(separator: " ").map { String($0) }
    let trimmed = words.first == "the" && words.count > 1 ? Array(words.dropFirst()) : words
    return trimmed.joined(separator: " ")
  }

  /// How well a name matches a spoken key: 3 for the same name, 2 when one
  /// starts the other, 1 when one contains the other, else 0.
  public static func score(_ candidate: String, _ key: String) -> Int {
    let name = spoken(candidate)
    guard !name.isEmpty, !key.isEmpty else { return 0 }
    if name == key { return 3 }
    if name.hasPrefix(key) || key.hasPrefix(name) { return 2 }
    if name.contains(key) || key.contains(name) { return 1 }
    return 0
  }

  /// What people call Liked Songs.
  public static let likedSongs: Set<String> = [
    "liked", "liked songs", "my liked songs", "likes", "my likes", "liked music",
    "favorites", "my favorites", "favorite songs", "my favorite songs",
    "favourites", "my favourites", "loved", "loved songs",
  ]

  /// A spoken playlist name without the words around it: "my Road Trip
  /// playlist" is "Road Trip".
  public static func withoutPlaylistWords(_ name: String) -> String {
    var words = clean(name).split(separator: " ").map(String.init)
    if words.count > 1, words.last?.lowercased() == "playlist" { words.removeLast() }
    if words.count > 1, words.first?.lowercased() == "my" { words.removeFirst() }
    return words.joined(separator: " ")
  }

  /// A spoken name to create a playlist with: as heard, except that one heard
  /// all in lowercase gets capitals ("road trip" → "Road Trip").
  public static func forNewPlaylist(_ name: String) -> String {
    let cleaned = clean(withoutPlaylistWords(name))
    guard cleaned == cleaned.lowercased() else { return cleaned }
    return cleaned.split(separator: " ")
      .map { word in word.prefix(1).uppercased() + word.dropFirst() }
      .joined(separator: " ")
  }
}
