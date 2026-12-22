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
    let equalizer = Equalizer(preampDb: -3, gainsDb: [0, 6])
    deck.equalizer.apply(equalizer, sampleRate: 48_000)
    XCTAssertFalse(deck.equalizer.bypass)
    XCTAssertEqual(deck.equalizer.bands[1].gain, 6)
    XCTAssertEqual(Double(deck.equalizer.globalGain), -9, accuracy: 0.05, "the preamp less the band's boost")
    deck.equalizer.apply(nil, sampleRate: 48_000)
    XCTAssertTrue(deck.equalizer.bypass)
  }

  func testHeadroomCoversTheHighestBoostOfTheBandsTogether() {
    XCTAssertEqual(boost(band: 5, by: 12).headroomDb(sampleRate: 48_000), 12, accuracy: 0.05)
    XCTAssertEqual(boost(band: 5, by: -12).headroomDb(sampleRate: 48_000), 0, "cuts need none")
    XCTAssertEqual(Equalizer(preampDb: 6, gainsDb: []).headroomDb(sampleRate: 48_000), 0, "the preamp is on top")
    // Neighbors overlap: three bands at +3 lift the frequencies between them by more.
    let bass = Equalizer(gainsDb: [3, 3, 3])
    XCTAssertEqual(bass.headroomDb(sampleRate: 44_100), 4.1, accuracy: 0.1)
    XCTAssertEqual(bass.outputGainDb(sampleRate: 44_100), -4.1, accuracy: 0.1)
    XCTAssertEqual(boost(band: 9, by: 12).headroomDb(sampleRate: 44_100), 12, accuracy: 0.1, "the top band, near Nyquist")
  }
}

/// The equalizer on real playback, rendered offline and measured.
final class EqualizerPlaybackTests: OfflineEngineTestCase {
  private func tone(_ id: String, _ equalizer: Equalizer?, hz: Double = 1000, amplitude: Double = 0.1) throws -> Track {
    let name = "eq-\(Int(hz))" + (amplitude == 0.1 ? "" : "-\(Int(amplitude * 100))")
    var track = track(id, try Tones.steady(name, hz: hz, seconds: 6, amplitude: amplitude))
    track.equalizer = equalizer
    return track
  }

  /// Loudness of the last half of `samples` against the unfiltered tone, in decibels.
  private func gainDb(_ samples: [Float], amplitude: Double = 0.1) -> Double {
    let reference = amplitude / 2.squareRoot()
    return 20 * log10(rms(samples[(samples.count / 2)...]) / reference)
  }

  private func peak(_ samples: [Float]) -> Float {
    samples[(samples.count / 2)...].map(abs).max() ?? 0
  }

  func testATrackWithoutAnEqualizerPassesThrough() throws {
    let samples = render([try tone("flat", nil)], seconds: 0.6)
    XCTAssertEqual(gainDb(samples), 0, accuracy: 0.05)
  }

  func testABoostedBandComesOutAtTheLevelItWentIn() throws {
    let samples = render([try tone("boost", boost(band: 5, by: 12))], seconds: 0.6)
    XCTAssertEqual(gainDb(samples), 0, accuracy: 0.5)
  }

  func testCutsAndPreampApply() throws {
    let samples = render([try tone("cut", Equalizer(preampDb: -6, gainsDb: []))], seconds: 0.6)
    XCTAssertEqual(gainDb(samples), -6, accuracy: 0.3)
  }

  func testFarFrequenciesGoDownByTheHeadroom() throws {
    let samples = render([try tone("far", boost(band: 0, by: 12))], seconds: 0.6)
    XCTAssertEqual(gainDb(samples), -12, accuracy: 0.3)
  }

  /// The bands together, measured where they peak (63.5 Hz, +7.9 dB).
  func testHeadroomMatchesWhatTheUnitDoes() throws {
    let equalizer = Equalizer(gainsDb: [6, 6, 4])
    let samples = render([try tone("overlap", equalizer, hz: 63.5)], seconds: 1.0)
    XCTAssertEqual(gainDb(samples), 0, accuracy: 0.5)
  }

  func testAFullScaleMasterWithABoostStaysUnderFullScale() throws {
    let samples = render([try tone("loud", Equalizer(gainsDb: [6, 5, 4, 2]), hz: 33, amplitude: 0.9)], seconds: 1.0)
    XCTAssertLessThanOrEqual(peak(samples), 0.92)
    XCTAssertEqual(gainDb(samples, amplitude: 0.9), 0, accuracy: 0.5, "nothing for the limiter to do")
  }

  func testTheLimiterCatchesAPreampPastFullScale() throws {
    let samples = render([try tone("hot", Equalizer(preampDb: 12, gainsDb: []), amplitude: 0.5)], seconds: 1.0)
    XCTAssertLessThanOrEqual(peak(samples), 1)
    XCTAssertGreaterThan(peak(samples), 0.9)
  }

  func testTheLimiterLeavesAudioUnderFullScaleAlone() throws {
    let samples = render([try tone("near-full", nil, amplitude: 0.95)], seconds: 1.0)
    XCTAssertEqual(peak(samples), 0.95, accuracy: 0.005)
  }

  func testAChangeAppliesWhilePlaying() throws {
    _ = render([try tone("live", nil)], seconds: 0.5)
    let cut = Equalizer(preampDb: -6, gainsDb: [])
    engine.setEqualizers(["live": cut])
    waitUntil("applied") { engine.current?.item.equalizer == cut }
    RunLoop.main.run(until: Date().addingTimeInterval(0.05))
    let quieter = engine.player.renderOffline(seconds: 0.4)
    XCTAssertEqual(gainDb(quieter), -6, accuracy: 0.5)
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
    let first = try tone("first", Equalizer(preampDb: -6, gainsDb: []))
    var second = track("second", try Tones.steady("eq-1k-short", hz: 1000, seconds: 1))
    second.equalizer = nil
    var short = first
    short.url = second.url
    let samples = render([short, second], seconds: 2.0)
    let rate = Int(sampleRate)
    XCTAssertEqual(20 * log10(rms(samples[rate / 2..<rate * 9 / 10]) / (0.1 / 2.squareRoot())), -6, accuracy: 0.5)
    XCTAssertEqual(20 * log10(rms(samples[rate * 3 / 2..<rate * 19 / 10]) / (0.1 / 2.squareRoot())), 0, accuracy: 0.3)
  }
}
