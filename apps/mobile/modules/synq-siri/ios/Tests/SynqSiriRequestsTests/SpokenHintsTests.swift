import XCTest

@testable import SynqSiriRequests

/// The fields are what Siri sent for each phrase on iOS 27: the first on
/// Shawn's phone, the rest in a simulator.
final class SpokenHintsTests: XCTestCase {
  func testBestOfComesBack() {
    // "Play my SYNQ Dev playlist Best Of Vices V1".
    let hints = SpokenHints(sort: .best)
    XCTAssertGreaterThan(hints.score("Best Of Vices V1", heard: "vices V1"), 0)
    XCTAssertGreaterThan(hints.score("The Best of Vices V1", heard: "vices V1"), 0)
    XCTAssertGreaterThan(hints.score("Vices V1: Best Of", heard: "vices V1"), 0)
    XCTAssertEqual(hints.score("Vices V1", heard: "vices V1"), 0)
    XCTAssertEqual(hints.score("Vices V1 (Demos & Rarities)", heard: "vices V1"), 0)
    XCTAssertEqual(hints.score("Best Of Vices V2", heard: "vices V1"), 0)
    XCTAssertEqual(hints.score("Best Of Weiland", heard: "vices V1"), 0)
  }

  func testNamesMadeOnlyOfFields() {
    XCTAssertGreaterThan(SpokenHints(topics: ["Sad"]).score("Sad Songs", heard: ""), 0)
    XCTAssertGreaterThan(SpokenHints(sort: .newest).score("New Music", heard: ""), 0)
    XCTAssertGreaterThan(SpokenHints(sort: .popular).score("Top Songs", heard: ""), 0)
    XCTAssertGreaterThan(SpokenHints(years: 1990...1999).score("90s Hits", heard: ""), 0)
    XCTAssertGreaterThan(SpokenHints(years: 2000...2009).score("The 2000s", heard: ""), 0)
    XCTAssertGreaterThan(SpokenHints(years: 2020...2020).score("Songs of 2020", heard: ""), 0)
    XCTAssertGreaterThan(SpokenHints(sort: .recommended).score("Liked Songs", heard: ""), 0)
  }

  func testMoreOfTheFieldsIsACloserMatch() {
    let hints = SpokenHints(sort: .popular, topics: ["Rock"])
    XCTAssertGreaterThan(hints.score("Popular Rock", heard: ""), hints.score("Rock", heard: ""))
  }

  func testWordsNobodySaidDontMatch() {
    XCTAssertEqual(SpokenHints(topics: ["Rock"]).score("Rock Climbing", heard: ""), 0)
    XCTAssertEqual(SpokenHints(topics: ["Rock"]).score("My Music", heard: ""), 0)
    XCTAssertEqual(SpokenHints().score("Vices V1", heard: "vices V1"), 0)
  }
}
