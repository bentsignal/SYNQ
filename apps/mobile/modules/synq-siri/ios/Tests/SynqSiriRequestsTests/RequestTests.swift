import XCTest

@testable import SynqSiriRequests

/// What Siri and Shortcuts requests play, as `SiriPlayback.play` works it out:
/// `shuffled(_:)`, then `PlayerSession.requested`.
final class RequestTests: XCTestCase {
  private let library = Array(1...40)
  private let liked = [5, 9, 13, 21, 34, 2, 7, 30]
  /// Three songs into a queue played in order, shuffle off.
  private let stored = PlayerSession(
    songIds: [1, 2, 3, 4, 5], index: 2, positionMs: 61_000, original: nil,
    source: ["kind": "album", "id": 4], shuffle: false, repeatMode: "all")

  private func request(
    _ asked: MediaSelection, shuffle: Bool?, stored: PlayerSession?, missing: Set<Int> = []
  ) -> PlayerSession? {
    PlayerSession.requested(
      asked.shuffled(shuffle), shuffle: shuffle, repeatMode: nil, stored: stored,
      songIds: { selection in
        switch selection {
        case .resume, .library: return self.library
        default: return self.liked
        }
      },
      exists: { !missing.contains($0) })
  }

  func testShuffleWithNothingNamedShufflesTheLibrary() throws {
    let session = try XCTUnwrap(request(.resume, shuffle: true, stored: stored))
    XCTAssertTrue(session.shuffle)
    XCTAssertEqual(session.songIds.sorted(), library)
    XCTAssertNotEqual(session.songIds, library)
    XCTAssertEqual(session.index, 0)
    XCTAssertEqual(session.positionMs, 0)
    XCTAssertEqual(session.source?["kind"] as? String, "library")
    // Turning shuffle off goes back to the library's order.
    XCTAssertEqual(session.original?.map { session.songIds[$0] }, library)
    XCTAssertEqual(session.json["shuffle"] as? Bool, true)
  }

  func testShuffleWithNothingNamedAndNothingStored() throws {
    let session = try XCTUnwrap(request(.resume, shuffle: true, stored: nil))
    XCTAssertTrue(session.shuffle)
    XCTAssertEqual(session.songIds.sorted(), library)
  }

  func testShufflingAgainMakesANewOrder() throws {
    let first = try XCTUnwrap(request(.resume, shuffle: true, stored: stored))
    let second = try XCTUnwrap(request(.resume, shuffle: true, stored: first))
    XCTAssertNotEqual(first.songIds, second.songIds)
    XCTAssertEqual(second.songIds.sorted(), library)
  }

  func testShuffleNothingNamedIsWhatTheShortcutPlays() {
    XCTAssertEqual(MediaSelection.resume.shuffled(true), .library(songId: nil))
    XCTAssertEqual(MediaSelection.library(songId: nil).shuffled(true), .library(songId: nil))
  }

  func testPlayWithNothingNamedResumes() throws {
    for shuffle in [nil, false] {
      XCTAssertEqual(MediaSelection.resume.shuffled(shuffle), .resume)
      let session = try XCTUnwrap(request(.resume, shuffle: shuffle, stored: stored))
      XCTAssertEqual(session.songIds, stored.songIds)
      XCTAssertEqual(session.index, 2)
      XCTAssertEqual(session.positionMs, 61_000)
      XCTAssertFalse(session.shuffle)
      XCTAssertEqual(session.repeatMode, "all")
    }
  }

  func testPlayWithNothingStoredShufflesTheLibrary() throws {
    let session = try XCTUnwrap(request(.resume, shuffle: nil, stored: nil))
    XCTAssertTrue(session.shuffle)
    XCTAssertEqual(session.songIds.sorted(), library)
  }

  func testShufflingSomethingNamedShufflesOnlyThat() throws {
    let named: [MediaSelection] = [.liked(playlistId: 1), .playlist(2), .album(3), .artist(4)]
    for selection in named {
      XCTAssertEqual(selection.shuffled(true), selection)
      let session = try XCTUnwrap(request(selection, shuffle: true, stored: stored))
      XCTAssertTrue(session.shuffle)
      XCTAssertEqual(session.songIds.sorted(), liked.sorted())
      XCTAssertEqual(session.original?.map { session.songIds[$0] }, liked)
      XCTAssertEqual(session.source?["kind"] as? String, selection.source["kind"] as? String)
    }
  }

  func testPlayingSomethingNamedKeepsItsOrder() throws {
    let session = try XCTUnwrap(request(.liked(playlistId: 1), shuffle: nil, stored: stored))
    XCTAssertFalse(session.shuffle)
    XCTAssertEqual(session.songIds, liked)
    XCTAssertEqual(session.index, 0)
  }

  func testASongPlaysFirst() throws {
    let shuffled = try XCTUnwrap(request(.library(songId: 12), shuffle: true, stored: stored))
    XCTAssertEqual(shuffled.songIds[shuffled.index], 12)
    XCTAssertTrue(shuffled.shuffle)
    // Not said: as the player was.
    let inOrder = try XCTUnwrap(request(.library(songId: 12), shuffle: nil, stored: stored))
    XCTAssertEqual(inOrder.songIds, library)
    XCTAssertEqual(inOrder.songIds[inOrder.index], 12)
  }

  func testDeletedSongsAreLeftOut() throws {
    let session = try XCTUnwrap(request(.resume, shuffle: true, stored: stored, missing: [1, 2]))
    XCTAssertEqual(session.songIds.sorted(), Array(3...40))
    XCTAssertNil(request(.resume, shuffle: true, stored: stored, missing: Set(library)))
  }
}
