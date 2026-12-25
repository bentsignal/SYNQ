import XCTest

@testable import SynqSiriRequests

/// The fields are what Siri sent for each phrase on iOS 27 (its log, in a
/// simulator).
final class SpokenRequestTests: XCTestCase {
  func testLikedSongsArriveAsFieldsWithTheAppAsTheName() {
    // "Shuffle my liked songs", "… in Sync Dev", "… in Sync", "… in SYNQ Dev".
    for name in [nil, "", "sync dev", "Sync", "synq dev", "in sync dev"] {
      XCTAssertEqual(SpokenRequest(name: name, mine: true, recommended: true), .liked, name ?? "nil")
    }
  }

  func testLikedSongsWithTheAppHeardAsTheBand() {
    for name in ["NSYNC", "*NSYNC", "'N Sync", "in NSYNC"] {
      XCTAssertEqual(SpokenRequest(name: name, mine: true, recommended: true), .liked, name)
    }
  }

  func testLikedSongsByName() {
    for name in ["liked songs", "my favorites in Sync Dev", "my liked songs on Sync", "my liked songs and sync"] {
      XCTAssertEqual(SpokenRequest(name: name), .liked, name)
    }
  }

  func testTheAppsNameAloneIsNothingNamed() {
    // "Shuffle Sync Dev", "Shuffle my songs in Sync Dev" (mine, not liked).
    for name in [nil, "Sync Dev", "SYNQ", "NSYNC", "in sync"] {
      XCTAssertEqual(SpokenRequest(name: name), .nothing, name ?? "nil")
      XCTAssertEqual(SpokenRequest(name: name, mine: true), .nothing, name ?? "nil")
    }
  }

  func testTheWholeLibrary() {
    XCTAssertEqual(SpokenRequest(name: "all my songs"), .library)
    XCTAssertEqual(SpokenRequest(name: "my music in Sync"), .library)
  }

  func testTheAppsNameComesOffTheEndOfAName() {
    XCTAssertEqual(SpokenRequest(name: "road trip in synq dev"), .named(["road trip in synq dev", "road trip"]))
    XCTAssertEqual(SpokenRequest(name: "road trip NSYNC"), .named(["road trip nsync", "road trip"]))
    XCTAssertEqual(SpokenRequest(name: "Road Trip", mine: true), .named(["road trip"]))
  }

  func testTitlesEndingInSyncAreKept() {
    XCTAssertEqual(SpokenRequest(name: "Out of Sync"), .named(["out of sync"]))
    // Tried whole first, so a song called this still plays.
    XCTAssertEqual(SpokenRequest(name: "Stay in Sync"), .named(["stay in sync", "stay"]))
  }

  func testANamedThingBeatsLiked() {
    XCTAssertEqual(SpokenRequest(name: "jazz", mine: true, recommended: true), .named(["jazz"]))
  }

  func testAPlaylistWhoseNameSiriLost() {
    // "Play my SYNQ Dev playlist Best Of Lowlight", most of it dropped.
    XCTAssertEqual(SpokenRequest(name: "Sync Dev", mine: true, playlist: true), .unnamedPlaylist)
    XCTAssertEqual(SpokenRequest(name: "best of lowlight", mine: true, playlist: true), .named(["best of lowlight"]))
  }
}
