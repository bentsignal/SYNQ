import XCTest

@testable import SynqAudioEngine

/// A stream player that does what it's told and records it; tests drive its
/// events.
@MainActor
final class FakeStreamPlayer: StreamPlayer {
  var onEvent: (@MainActor (StreamPlayerEvent) -> Void)?
  var repeatsOne = false
  var isPlaying = false
  var isLoading = false
  var positionMs: Double = 0
  var durationMs: Double = 0

  private(set) var run: [String] = []
  private(set) var index = 0
  private(set) var calls: [String] = []

  func load(_ ids: [String], index: Int, positionMs: Double, play: Bool) {
    run = ids
    self.index = index
    self.positionMs = positionMs
    isPlaying = play
    calls.append("load \(ids.joined(separator: ",")) @\(index)")
  }

  func skip(to index: Int, play: Bool) {
    self.index = index
    isPlaying = play
    calls.append("skip \(index)")
  }

  func replaceUpcoming(_ ids: [String]) {
    run = [run[index]] + ids
    index = 0
    calls.append("upcoming \(ids.joined(separator: ","))")
  }

  func play() { isPlaying = true; onEvent?(.changed) }
  func pause() { isPlaying = false; onEvent?(.changed) }
  func stop() { isPlaying = false; run = []; calls.append("stop") }
  func seek(toMs: Double) { positionMs = toMs; calls.append("seek \(Int(toMs))") }

  /// Plays on to the next entry of its run, or ends it.
  func finishCurrent() {
    if index + 1 < run.count {
      index += 1
      onEvent?(.advanced(index: index))
    } else {
      isPlaying = false
      onEvent?(.ended)
    }
  }
}

func stream(_ id: String) -> Track {
  Track(id: id, url: nil, appleMusicId: "am-\(id)", title: "Stream \(id)", artist: "Artist", durationMs: 200_000)
}

final class StreamTests: EngineTestCase {
  private var fake: FakeStreamPlayer!

  override func setUp() {
    super.setUp()
    MainActor.assumeIsolated {
      fake = FakeStreamPlayer()
      engine.streamPlayer = fake
    }
  }

  func testHandsTheStreamPlayerTheRunOfStreamEntries() {
    engine.setQueue([stream("x"), stream("y"), Tracks.a, stream("z")], play: true)

    XCTAssertEqual(fake.calls, ["load am-x,am-y @0"])
    XCTAssertEqual(engine.status, .playing)
    XCTAssertEqual(engine.snapshot().trackId, "x")
    XCTAssertNil(engine.current)
    XCTAssertTrue(engine.player.items().isEmpty)
  }

  func testFollowsTheStreamPlayerThenPlaysTheFileAfterTheRun() {
    engine.setQueue([stream("x"), stream("y"), Tracks.a], play: true)

    fake.finishCurrent()
    XCTAssertEqual(engine.currentIndex, 1)
    XCTAssertEqual(engine.snapshot().trackId, "y")

    fake.finishCurrent()
    XCTAssertEqual(fake.calls.last, "stop")
    XCTAssertEqual(engine.snapshot().trackId, "a")
    waitForStatus(.playing)
  }

  func testAFileHandsOverToAStreamWhenItEnds() {
    engine.setQueue([Tracks.ad, stream("x")], play: true)
    waitForStatus(.playing)
    XCTAssertTrue(fake.calls.isEmpty, "a stream entry is never preloaded")

    waitUntil("the stream starts", timeout: 5) { fake.calls == ["load am-x @0"] }
    XCTAssertEqual(engine.snapshot().trackId, "x")
    XCTAssertNil(engine.current)
    XCTAssertEqual(engine.status, .playing)
  }

  func testSkipsWithinTheRunItHasAndReloadsOutsideIt() {
    engine.setQueue([stream("x"), stream("y"), stream("z")], play: true)

    engine.next()
    XCTAssertEqual(fake.calls.last, "skip 1")
    engine.previous()
    XCTAssertEqual(fake.calls.last, "skip 0")
    engine.skip(to: 2)
    XCTAssertEqual(fake.calls.last, "skip 2")
    XCTAssertEqual(engine.currentIndex, 2)
  }

  func testTransportAndSeekGoToTheStreamPlayer() {
    engine.setQueue([stream("x")], play: true)

    engine.pause()
    XCTAssertFalse(fake.isPlaying)
    XCTAssertEqual(engine.status, .paused)
    engine.toggle()
    XCTAssertTrue(fake.isPlaying)
    XCTAssertTrue(engine.seek(toMs: 12_000))
    XCTAssertEqual(fake.calls.last, "seek 12000")
    XCTAssertEqual(engine.positionMs, 12_000)

    fake.isPlaying = false
    fake.isLoading = true
    XCTAssertEqual(engine.status, .loading)
  }

  func testQueueEditsReplaceWhatFollowsTheCurrentStreamEntry() {
    engine.setQueue([stream("x"), stream("y")], play: true)

    engine.insert([stream("z")], at: 1)
    XCTAssertEqual(fake.calls.last, "upcoming am-z,am-y")
    XCTAssertEqual(fake.run, ["am-x", "am-z", "am-y"])

    engine.remove([2])
    XCTAssertEqual(fake.calls.last, "upcoming am-z")
    XCTAssertEqual(engine.snapshot().trackId, "x")
  }

  func testTheQueueEndsAfterTheLastStreamEntry() {
    engine.setQueue([stream("x")], play: true)
    fake.finishCurrent()
    XCTAssertEqual(engine.status, .ended)
  }

  func testRepeatOneIsTheStreamPlayers() {
    engine.setQueue([stream("x")], play: true)
    engine.setRepeatMode(.one)
    XCTAssertTrue(fake.repeatsOne)
  }

  func testAFailedStreamEntryIsSkipped() {
    engine.setQueue([stream("x"), Tracks.a], play: true)
    fake.onEvent?(.failed(index: 0, message: "This song needs an Apple Music subscription."))

    XCTAssertEqual(recorder.errors.map(\.trackId), ["x"])
    XCTAssertEqual(engine.snapshot().trackId, "a")
  }

  func testWithoutAStreamPlayerStreamEntriesCantPlay() {
    engine.streamPlayer = nil
    engine.setQueue([stream("x"), Tracks.a], play: true)

    XCTAssertEqual(recorder.errors.map(\.code), [.loadFailed])
    XCTAssertEqual(engine.snapshot().trackId, "a")
  }
}
