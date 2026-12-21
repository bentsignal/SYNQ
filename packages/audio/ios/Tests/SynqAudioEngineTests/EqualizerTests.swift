import AVFoundation
import XCTest

@testable import SynqAudioEngine

/// Gains for one band, the rest flat.
private func boost(band: Int, by db: Double) -> Equalizer {
  var gains = Array(repeating: 0.0, count: Equalizer.frequencies.count)
  gains[band] = db
  return Equalizer(gainsDb: gains)
}

final class EqualizerTests: XCTestCase {
  func testSettingsAreClampedAndPadded() {
    let equalizer = Equalizer(preampDb: -40, gainsDb: [20, -3, .nan])
    XCTAssertEqual(equalizer.preampDb, -12)
    XCTAssertEqual(equalizer.gainsDb, [12, -3, 0, 0, 0, 0, 0, 0, 0, 0])
    XCTAssertFalse(equalizer.isFlat)
    XCTAssertTrue(Equalizer(gainsDb: []).isFlat)
  }

  func testTheUnitIsSetUpAsTenOctaveBands() {
    let deck = Deck()
    XCTAssertEqual(deck.equalizer.bands.map { Double($0.frequency) }, Equalizer.frequencies)
    XCTAssertTrue(deck.equalizer.bands.allSatisfy { $0.filterType == .parametric && $0.bandwidth == 1 })
    XCTAssertTrue(deck.equalizer.bypass, "flat until set")
    deck.equalizer.apply(Equalizer(preampDb: -3, gainsDb: [0, 6]))
    XCTAssertFalse(deck.equalizer.bypass)
    XCTAssertEqual(deck.equalizer.bands[1].gain, 6)
    XCTAssertEqual(deck.equalizer.globalGain, -3)
    deck.equalizer.apply(nil)
    XCTAssertTrue(deck.equalizer.bypass)
  }
}

/// The equalizer on real playback, rendered offline and measured.
final class EqualizerPlaybackTests: OfflineEngineTestCase {
  private func tone(_ id: String, _ equalizer: Equalizer?) throws -> Track {
    var track = track(id, try Tones.steady("eq-1k", hz: 1000, seconds: 6))
    track.equalizer = equalizer
    return track
  }

  /// Loudness of the last half of `samples` against the unfiltered tone, in decibels.
  private func gainDb(_ samples: [Float]) -> Double {
    let reference = 0.1 / 2.squareRoot()
    return 20 * log10(rms(samples[(samples.count / 2)...]) / reference)
  }

  func testATrackWithoutAnEqualizerPassesThrough() throws {
    let samples = render([try tone("flat", nil)], seconds: 0.6)
    XCTAssertEqual(gainDb(samples), 0, accuracy: 0.05)
  }

  func testBoostsTheBandItIsSetTo() throws {
    let samples = render([try tone("boost", boost(band: 5, by: 12))], seconds: 0.6)
    XCTAssertEqual(gainDb(samples), 12, accuracy: 0.5)
  }

  func testCutsAndPreampApply() throws {
    let samples = render([try tone("cut", Equalizer(preampDb: -6, gainsDb: []))], seconds: 0.6)
    XCTAssertEqual(gainDb(samples), -6, accuracy: 0.3)
  }

  func testLeavesFarFrequenciesNearlyAlone() throws {
    let samples = render([try tone("far", boost(band: 0, by: 12))], seconds: 0.6)
    XCTAssertEqual(gainDb(samples), 0, accuracy: 0.3)
  }

  func testAChangeAppliesWhilePlaying() throws {
    _ = render([try tone("live", nil)], seconds: 0.5)
    engine.setEqualizers(["live": boost(band: 5, by: 6)])
    waitUntil("applied") { engine.current?.item.equalizer == boost(band: 5, by: 6) }
    RunLoop.main.run(until: Date().addingTimeInterval(0.05))
    let boosted = engine.player.renderOffline(seconds: 0.4)
    XCTAssertEqual(gainDb(boosted), 6, accuracy: 0.5)
    engine.setEqualizers(["live": nil])
    RunLoop.main.run(until: Date().addingTimeInterval(0.05))
    let flat = engine.player.renderOffline(seconds: 0.4)
    XCTAssertEqual(gainDb(flat), 0, accuracy: 0.3)
  }

  func testSettingTheQueueAgainUpdatesThePlayingItemsEqualizer() throws {
    _ = render([try tone("again", nil)], seconds: 0.3)
    let item = engine.current!.item
    engine.setQueue([try tone("again", boost(band: 5, by: 6))])
    XCTAssertTrue(engine.current?.item === item, "kept playing")
    XCTAssertEqual(item.equalizer, boost(band: 5, by: 6))
  }

  func testEachTrackKeepsItsOwnEqualizerAcrossAGaplessChange() throws {
    let first = try tone("first", boost(band: 5, by: 6))
    var second = track("second", try Tones.steady("eq-1k-short", hz: 1000, seconds: 1))
    second.equalizer = nil
    var short = first
    short.url = second.url
    let samples = render([short, second], seconds: 2.0)
    let rate = Int(sampleRate)
    XCTAssertEqual(20 * log10(rms(samples[rate / 2..<rate * 9 / 10]) / (0.1 / 2.squareRoot())), 6, accuracy: 0.5)
    XCTAssertEqual(20 * log10(rms(samples[rate * 3 / 2..<rate * 19 / 10]) / (0.1 / 2.squareRoot())), 0, accuracy: 0.3)
  }
}
