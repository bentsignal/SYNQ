import Foundation
import os

/// The last few hundred things SYNQ asked of MusicKit's player and what it
/// reported back, for reading over Metro (`SynqAppleMusic.log()`) when
/// Apple Music misbehaves on a phone. Also in the device log.
@MainActor
final class AppleMusicLog {
  static let shared = AppleMusicLog()
  private static let limit = 300
  private let logger = Logger(subsystem: "com.directedbyshawn.synq", category: "AppleMusic")
  private var lines = [String]()
  private let start = Date()

  func add(_ line: String) {
    let seconds = String(format: "%.2f", Date().timeIntervalSince(start))
    lines.append("\(seconds) \(line)")
    if lines.count > Self.limit { lines.removeFirst(lines.count - Self.limit) }
    logger.log("\(line, privacy: .public)")
  }

  var text: String { lines.joined(separator: "\n") }
}
