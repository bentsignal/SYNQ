import Foundation

/// How one track joins the next: gapless by default, or crossfaded.
public struct TransitionSettings: Equatable, Sendable {
  /// How long tracks overlap, faded into each other; 0 is gapless.
  public var crossfadeMs: Double
  /// An album's tracks played in order stay gapless even with a crossfade,
  /// since many albums run one track into the next.
  public var gaplessAlbums: Bool

  public static let maxCrossfadeMs: Double = 12_000

  public init(crossfadeMs: Double = 0, gaplessAlbums: Bool = true) {
    self.crossfadeMs = crossfadeMs.isFinite ? min(max(crossfadeMs, 0), Self.maxCrossfadeMs) : 0
    self.gaplessAlbums = gaplessAlbums
  }

  /// The crossfade from `from` into `to`; 0 is gapless. Repeating a track
  /// is always gapless.
  func crossfadeMs(from: Track, to: Track, repeatsTrack: Bool) -> Double {
    guard crossfadeMs > 0, !repeatsTrack else { return 0 }
    if gaplessAlbums, Self.isAlbumInOrder(from, to) { return 0 }
    return crossfadeMs
  }

  /// `to` comes after `from` on the same album: a later track number, or a
  /// later disc. Numbers can skip (a compilation keeps its source's), so any
  /// later one counts. Without track numbers, any two tracks of one album
  /// count. Shuffle turns this off from JavaScript.
  static func isAlbumInOrder(_ from: Track, _ to: Track) -> Bool {
    guard let album = from.albumId, album == to.albumId else { return false }
    guard let fromTrack = from.trackNumber, let toTrack = to.trackNumber else { return true }
    let fromDisc = from.discNumber ?? 1
    let toDisc = to.discNumber ?? 1
    if toDisc == fromDisc { return toTrack > fromTrack }
    return toDisc > fromDisc
  }
}
