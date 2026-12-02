import AVFoundation
import XCTest

@testable import SynqAudioEngine

private let sampleRate = 44_100.0

/// Gains for one band, the rest flat.
private func boost(band: Int, by db: Double) -> Equalizer {
  var gains = Array(repeating: 0.0, count: Equalizer.frequencies.count)
  gains[band] = db
  return Equalizer(gainsDb: gains)
}

/// Runs a stereo, non-interleaved sine through `processor` (prepared here) and
/// returns the gain of the last half second, in decibels.
private func measuredGainDb(_ processor: EqualizerProcessor, frequency: Double) -> Double {
  let frames = 4096
  let seconds = 1.5
  processor.prepare(sampleRate: sampleRate, channels: 2, isFloat32: true, interleaved: false)
  let left = UnsafeMutablePointer<Float>.allocate(capacity: frames)
  let right = UnsafeMutablePointer<Float>.allocate(capacity: frames)
  defer {
    left.deallocate()
    right.deallocate()
  }
  let list = AudioBufferList.allocate(maximumBuffers: 2)
  defer { free(list.unsafeMutablePointer) }

  var inputPower = 0.0
  var outputPower = 0.0
  let total = Int(seconds * sampleRate)
  let measureFrom = total - Int(0.5 * sampleRate)
  var position = 0
  while position < total {
    let count = min(frames, total - position)
    var input: [Float] = []
    for frame in 0..<count {
      let value = Float(0.25 * sin(2 * .pi * frequency * Double(position + frame) / sampleRate))
      left[frame] = value
      right[frame] = value
      input.append(value)
    }
    let bytes = UInt32(count * MemoryLayout<Float>.size)
    list[0] = AudioBuffer(mNumberChannels: 1, mDataByteSize: bytes, mData: left)
    list[1] = AudioBuffer(mNumberChannels: 1, mDataByteSize: bytes, mData: right)
    processor.process(list, frames: count)
    for frame in 0..<count where position + frame >= measureFrom {
      inputPower += Double(input[frame] * input[frame])
      outputPower += Double(left[frame] * left[frame])
      XCTAssertEqual(left[frame], right[frame], accuracy: 1e-6, "both channels filtered alike")
    }
    position += count
  }
  return 10 * log10(outputPower / inputPower)
}

final class EqualizerTests: XCTestCase {
  func testSettingsAreClampedAndPadded() {
    let equalizer = Equalizer(preampDb: -40, gainsDb: [20, -3, .nan])
    XCTAssertEqual(equalizer.preampDb, -12)
    XCTAssertEqual(equalizer.gainsDb, [12, -3, 0, 0, 0, 0, 0, 0, 0, 0])
    XCTAssertFalse(equalizer.isFlat)
    XCTAssertTrue(Equalizer(gainsDb: []).isFlat)
  }

  func testEachBandPeaksAtItsGainAndLeavesFarFrequenciesAlone() {
    for frequency in Equalizer.frequencies {
      let filter = Biquad.peaking(frequency: frequency, gainDb: 9, sampleRate: sampleRate)
      XCTAssertEqual(filter.responseDb(at: frequency, sampleRate: sampleRate), 9, accuracy: 0.01, "\(frequency) Hz")
      let far = frequency >= 1000 ? frequency / 16 : frequency * 16
      XCTAssertEqual(filter.responseDb(at: far, sampleRate: sampleRate), 0, accuracy: 0.5, "\(frequency) Hz at \(far) Hz")
    }
  }

  func testABandPastNyquistIsLeftOut() {
    XCTAssertEqual(Biquad.peaking(frequency: 16000, gainDb: 6, sampleRate: 22_050), .identity)
  }

  func testBoostsTheBandItIsSetTo() {
    let processor = EqualizerProcessor(boost(band: 5, by: 12))
    XCTAssertEqual(measuredGainDb(processor, frequency: 1000), 12, accuracy: 0.3)
  }

  func testCutsTheBandItIsSetTo() {
    let processor = EqualizerProcessor(boost(band: 2, by: -9))
    XCTAssertEqual(measuredGainDb(processor, frequency: 125), -9, accuracy: 0.3)
  }

  func testLeavesOtherFrequenciesNearlyAlone() {
    let processor = EqualizerProcessor(boost(band: 0, by: 12))
    XCTAssertEqual(measuredGainDb(processor, frequency: 4000), 0, accuracy: 0.2)
  }

  func testPreampScalesEverything() {
    let processor = EqualizerProcessor(Equalizer(preampDb: -6, gainsDb: []))
    XCTAssertEqual(measuredGainDb(processor, frequency: 500), -6, accuracy: 0.2)
  }

  func testOffAndFlatPassAudioThroughUntouched() {
    XCTAssertEqual(measuredGainDb(EqualizerProcessor(nil), frequency: 1000), 0, accuracy: 1e-9)
    XCTAssertEqual(measuredGainDb(EqualizerProcessor(Equalizer(gainsDb: [])), frequency: 1000), 0, accuracy: 1e-9)
  }

  func testPicksUpAChangeOnTheNextBuffer() {
    let processor = EqualizerProcessor(nil)
    XCTAssertEqual(measuredGainDb(processor, frequency: 1000), 0, accuracy: 1e-9)
    processor.set(boost(band: 5, by: 6))
    XCTAssertEqual(measuredGainDb(processor, frequency: 1000), 6, accuracy: 0.3)
    processor.set(nil)
    XCTAssertEqual(measuredGainDb(processor, frequency: 1000), 0, accuracy: 1e-9)
  }

  func testOnlyFiltersFloatAudio() {
    let processor = EqualizerProcessor(boost(band: 5, by: 12))
    processor.prepare(sampleRate: sampleRate, channels: 2, isFloat32: false, interleaved: true)
    var samples: [Float] = [0.5, 0.5]
    samples.withUnsafeMutableBufferPointer { buffer in
      let list = AudioBufferList.allocate(maximumBuffers: 1)
      defer { free(list.unsafeMutablePointer) }
      list[0] = AudioBuffer(mNumberChannels: 2, mDataByteSize: 8, mData: buffer.baseAddress)
      processor.process(list, frames: 1)
    }
    XCTAssertEqual(samples, [0.5, 0.5])
    XCTAssertEqual(processor.framesProcessed, 0)
  }
}

/// The equalizer on real items in AVQueuePlayer.
final class EqualizerPlaybackTests: EngineTestCase {
  private var boosted: Equalizer { boost(band: 1, by: 6) }

  private func equalized(_ track: Track, _ equalizer: Equalizer?) -> Track {
    var track = track
    track.equalizer = equalizer
    return track
  }

  func testATrackWithoutAnEqualizerPassesThrough() {
    engine.setQueue([Tracks.long], play: true)
    waitForStatus(.playing)
    XCTAssertNotNil(engine.current?.item.audioMix, "the tap is ready for a change")
    XCTAssertNil(engine.current?.equalizer.equalizer)
    run(for: 0.5)
    XCTAssertEqual(engine.current?.equalizer.framesProcessed, 0)
  }

  func testFiltersATrackWithAnEqualizerWhileItPlays() {
    engine.setQueue([equalized(Tracks.long, boosted)], play: true)
    waitForStatus(.playing)
    XCTAssertNotNil(engine.current?.item.audioMix)
    let processor = engine.current!.equalizer
    waitUntil("the tap to filter audio") { processor.framesProcessed > 4096 }
  }

  func testChangesTheCurrentAndPreloadedItemsWithoutReloading() {
    engine.setQueue([Tracks.long, Tracks.long2], play: true)
    waitForStatus(.playing)
    let item = engine.current!.item
    let preloaded = engine.upcoming!.item

    engine.setEqualizers(["long": boosted, "long2": boosted])
    XCTAssertTrue(engine.current?.item === item)
    XCTAssertTrue(engine.upcoming?.item === preloaded)
    XCTAssertEqual(engine.current?.equalizer.equalizer, boosted)
    XCTAssertEqual(engine.upcoming?.equalizer.equalizer, boosted)
    XCTAssertEqual(engine.tracks.map(\.equalizer), [boosted, boosted])
    let processor = engine.current!.equalizer
    waitUntil("the tap to filter audio") { processor.framesProcessed > 4096 }

    engine.setEqualizers(["long": nil])
    XCTAssertNil(engine.current?.equalizer.equalizer)
    XCTAssertEqual(engine.status, .playing)
  }

  /// Right as an item starts is when attaching a tap could stall it.
  func testAChangeAsPlaybackStartsKeepsPlaying() {
    for _ in 0..<3 {
      engine.setQueue([Tracks.long, Tracks.long2], play: true)
      waitForStatus(.playing)
      engine.setEqualizers(["long": boosted, "long2": boosted])
      let start = engine.positionMs
      waitUntil("playback to move on") { engine.positionMs > start + 300 }
      engine.setQueue([Tracks.a])
    }
  }

  func testSettingTheQueueAgainUpdatesThePlayingItemsEqualizer() {
    engine.setQueue([Tracks.long], play: true)
    waitForStatus(.playing)
    let item = engine.current!.item
    engine.setQueue([equalized(Tracks.long, boosted)])
    XCTAssertTrue(engine.current?.item === item, "kept playing")
    XCTAssertEqual(engine.current?.equalizer.equalizer, boosted)
  }

  func testStillAdvancesGaplesslyWithAnEqualizer() {
    engine.setQueue([equalized(Tracks.a, boosted), equalized(Tracks.b, boosted)], play: true)
    waitForStatus(.ended)
    XCTAssertEqual(recorder.playedTrackIds, ["a", "b"])
  }
}
