import AVFoundation
import XCTest

@testable import SynqAudioEngine

/// Track changes rendered offline and checked sample by sample: one tone cut
/// into tracks must come out as one unbroken tone.
final class GaplessTests: OfflineEngineTestCase {
  private func assertGapless(
    _ encoding: Tones.Encoding,
    sampleRate fileRate: Double = 44_100,
    channels: Int = 2,
    lossy: Bool = false,
    padded: Bool = false,
    file: StaticString = #filePath,
    line: UInt = #line
  ) throws {
    let name = "gapless-\(encoding.rawValue)-\(Int(fileRate))-\(channels)\(padded ? "-padded" : "")"
    let urls = try Tones.album(name, encoding: encoding, sampleRate: fileRate, channels: channels, padded: padded)
    let samples = render(albumTracks(urls, album: name), seconds: 3.5, file: file, line: line)
    let report = Continuity(samples, sampleRate: sampleRate)
    XCTAssertEqual(report.seconds, 3.0, accuracy: lossy ? 0.01 : 0.002, "length: nothing added or lost", file: file, line: line)
    XCTAssertLessThanOrEqual(report.longestSilence, 3, "no silence between tracks", file: file, line: line)
    XCTAssertLessThan(report.maxStep, smoothStep(lossy: lossy), "no click at a track change", file: file, line: line)
    XCTAssertEqual(recorder.playedTrackIds, (1...3).map { "\(name)-\($0)" }, file: file, line: line)
  }

  func testWAVIsGapless() throws {
    try assertGapless(.wav)
  }

  func testWAVAtTheEngineRateIsGapless() throws {
    try assertGapless(.wav, sampleRate: 48_000)
  }

  func testALACIsGapless() throws {
    try assertGapless(.alac)
  }

  func testFLACIsGapless() throws {
    try assertGapless(.flac)
  }

  func testAACIsGapless() throws {
    try assertGapless(.aac, lossy: true)
  }

  func testAACThatDoesntRecordItsPaddingIsGapless() throws {
    try assertGapless(.aacUnmarked, lossy: true)
  }

  func testPaddingDecodedIntoAWAVIsTrimmed() throws {
    try assertGapless(.wav, padded: true)
  }

  func testEveryFileIsReadForPaddingWhateverItRecords() throws {
    let unmarked = try Tones.album("padding-unmarked", encoding: .aacUnmarked)[1]
    let padding = EdgeSilence.padding(of: try AVAudioFile(forReading: unmarked))
    XCTAssertEqual(padding.start, 2112, accuracy: 8, "the encoder's priming")
    XCTAssertGreaterThan(padding.end, 0, "the last packet's remainder")
    let padded = try Tones.album("padding-wav-padded", encoding: .wav, padded: true)[1]
    let wav = EdgeSilence.padding(of: try AVAudioFile(forReading: padded))
    XCTAssertEqual(wav.start, 2205, accuracy: 2, "50 ms the file doesn't mark")
    XCTAssertEqual(wav.end, 1323, accuracy: 2, "30 ms the file doesn't mark")
    // Music right at the edges (trimmed by the file's own record, or cut
    // there) stays exactly as it is.
    for encoding in [Tones.Encoding.aac, .wav, .alac, .flac] {
      let url = try Tones.album("padding-\(encoding.rawValue)", encoding: encoding)[1]
      let padding = EdgeSilence.padding(of: try AVAudioFile(forReading: url))
      XCTAssertEqual(padding.start, 0, "\(encoding)")
      XCTAssertEqual(padding.end, 0, "\(encoding)")
    }
  }

  func testAPauseLongerThanPaddingIsKept() throws {
    let url = Fixtures.directory.appendingPathComponent("padding-pause.aac")
    if !FileManager.default.fileExists(atPath: url.path) {
      let rate = 44_100.0
      let file = try AVAudioFile(
        forWriting: url,
        settings: Tones.Encoding.aacUnmarked.settings(sampleRate: rate, channels: 2),
        commonFormat: .pcmFormatFloat32,
        interleaved: false
      )
      // A second of silence, then a second of tone.
      let frames = Int(rate * 2)
      let buffer = AVAudioPCMBuffer(pcmFormat: file.processingFormat, frameCapacity: AVAudioFrameCount(frames))!
      buffer.frameLength = AVAudioFrameCount(frames)
      for frame in 0..<frames {
        let value: Float = frame < Int(rate) ? 0 : Float(0.5 * sin(2 * .pi * 440 * Double(frame) / rate))
        buffer.floatChannelData![0][frame] = value
        buffer.floatChannelData![1][frame] = value
      }
      try file.write(from: buffer)
    }
    let padding = EdgeSilence.padding(of: try AVAudioFile(forReading: url))
    XCTAssertEqual(padding.start, 0, "a pause longer than any padding is the music's")
  }

  func testMonoIsGaplessAndInBothChannels() throws {
    try assertGapless(.wav, channels: 1)
  }

  func testHighResolutionIsGapless() throws {
    try assertGapless(.wav, sampleRate: 96_000)
  }

  func testRepeatOneLoopsWithoutAGap() throws {
    let url = try Tones.steady("loop", hz: 375, seconds: 0.64, amplitude: 0.5)
    engine.setRepeatMode(.one)
    // 375 Hz fits a whole number of cycles in 0.64 s, so the loop is seamless.
    let samples = render([track("loop", url)], seconds: 2.5)
    let report = Continuity(samples, sampleRate: sampleRate)
    XCTAssertLessThanOrEqual(report.longestSilence, 3)
    XCTAssertLessThan(report.maxStep, Float(0.5 * 2 * .pi * 375 / sampleRate) * 1.15)
  }

  func testSeekingToTheVeryEndMovesOn() throws {
    let name = "gapless-end"
    let tracks = albumTracks(try Tones.album(name, encoding: .wav, count: 2), album: name)
    _ = render(tracks, seconds: 0.2)
    engine.seek(toMs: 1000)
    run(for: 0.05)
    _ = engine.player.renderOffline(seconds: 0.2)
    waitUntil("second track") { engine.snapshot().trackId == "\(name)-2" }
    XCTAssertEqual(engine.status, .playing)
  }

  func testPausingRightBeforeATrackChangeStaysGapless() throws {
    let name = "gapless-pause"
    let urls = try Tones.album(name, encoding: .wav, count: 2)
    var samples = render(albumTracks(urls, album: name), seconds: 0.9)
    engine.pause()
    waitForStatus(.paused)
    engine.play()
    waitForStatus(.playing)
    let resumed = engine.player.renderOffline(seconds: 1.5)
    // It resumes where it paused (give or take the last render), ramped in.
    XCTAssertEqual(Continuity(samples + resumed, sampleRate: sampleRate).seconds, 2.0, accuracy: 0.03)
    XCTAssertLessThan(abs(resumed[0]), 0.01, "no click on resume")
    // The change into the second track, after the resume, is gapless.
    let report = Continuity(Array(resumed.dropFirst(Int(sampleRate / 20))), sampleRate: sampleRate)
    XCTAssertLessThanOrEqual(report.longestSilence, 3)
    XCTAssertLessThan(report.maxStep, smoothStep(lossy: false))
  }
}

/// Crossfades rendered offline.
final class CrossfadeTests: OfflineEngineTestCase {
  private func tones() throws -> [Track] {
    [
      track("low", try Tones.steady("cross-low", hz: 440, seconds: 3, amplitude: 0.3)),
      track("high", try Tones.steady("cross-high", hz: 660, seconds: 3, amplitude: 0.3)),
    ]
  }

  func testOverlapsTracksByTheCrossfade() throws {
    engine.setTransitions(TransitionSettings(crossfadeMs: 1000))
    let samples = render(try tones(), seconds: 6)
    let report = Continuity(samples, sampleRate: sampleRate)
    XCTAssertEqual(report.seconds, 5.0, accuracy: 0.01, "3 s + 3 s, one second shared")
    // No dip: every 10 ms is near the tones' own loudness (the two tones beat
    // against each other, so single samples can sit near zero).
    let window = Int(sampleRate / 100)
    let quietest = stride(from: window, to: Int(4.9 * sampleRate), by: window)
      .map { rms(samples[$0..<$0 + window]) }
      .min() ?? 0
    XCTAssertGreaterThan(quietest, 0.15)
    // Equal-power: about as loud through the fade as either tone alone.
    let rate = Int(sampleRate)
    let alone = rms(samples[rate / 2..<rate])
    let during = rms(samples[rate * 2 + rate / 4..<rate * 2 + rate * 3 / 4])
    XCTAssertEqual(during / alone, 1, accuracy: 0.15)
    XCTAssertEqual(recorder.playedTrackIds, ["low", "high"])
  }

  func testTheNextTrackTakesOverWhenItStartsFadingIn() throws {
    engine.setTransitions(TransitionSettings(crossfadeMs: 1000))
    _ = render(try tones(), seconds: 1.9)
    XCTAssertEqual(engine.snapshot().trackId, "low")
    _ = engine.player.renderOffline(seconds: 0.3)
    XCTAssertEqual(engine.snapshot().trackId, "high")
    XCTAssertLessThan(engine.positionMs, 400)
  }

  func testAnAlbumInOrderStaysGaplessWithACrossfade() throws {
    engine.setTransitions(TransitionSettings(crossfadeMs: 1000, gaplessAlbums: true))
    let name = "cross-album"
    let urls = try Tones.album(name, encoding: .wav, count: 3)
    let samples = render(albumTracks(urls, album: name), seconds: 3.5)
    let report = Continuity(samples, sampleRate: sampleRate)
    XCTAssertEqual(report.seconds, 3.0, accuracy: 0.002)
    XCTAssertLessThan(report.maxStep, smoothStep(lossy: false))
  }

  func testAnAlbumCrossfadesWhenGaplessAlbumsIsOff() throws {
    engine.setTransitions(TransitionSettings(crossfadeMs: 200, gaplessAlbums: false))
    let name = "cross-album-off"
    let urls = try Tones.album(name, encoding: .wav, count: 3)
    let samples = render(albumTracks(urls, album: name), seconds: 3.5)
    XCTAssertEqual(Continuity(samples, sampleRate: sampleRate).seconds, 2.6, accuracy: 0.01)
  }

  func testPausingJustBeforeAFadeStillFades() throws {
    engine.setTransitions(TransitionSettings(crossfadeMs: 1000))
    var samples = render(try tones(), seconds: 1.8)
    engine.pause()
    waitForStatus(.paused)
    engine.play()
    waitForStatus(.playing)
    samples += engine.player.renderOffline(seconds: 4)
    XCTAssertEqual(Continuity(samples, sampleRate: sampleRate).seconds, 5.0, accuracy: 0.03)
    XCTAssertEqual(recorder.playedTrackIds, ["low", "high"])
  }

  func testTurningCrossfadeOnAppliesToTheNextChange() throws {
    let tracks = try tones()
    _ = render(tracks, seconds: 1.0)
    engine.setTransitions(TransitionSettings(crossfadeMs: 1000))
    let samples = engine.player.renderOffline(seconds: 5)
    XCTAssertEqual(Continuity(samples, sampleRate: sampleRate).seconds, 4.0, accuracy: 0.01)
  }

  func testTurningCrossfadeOffBeforeTheFadeIsGapless() throws {
    engine.setTransitions(TransitionSettings(crossfadeMs: 1000))
    _ = render(try tones(), seconds: 1.0)
    engine.setTransitions(TransitionSettings(crossfadeMs: 0))
    let samples = engine.player.renderOffline(seconds: 5.5)
    XCTAssertEqual(Continuity(samples, sampleRate: sampleRate).seconds, 5.0, accuracy: 0.01)
  }

  func testSkippingDuringAFadeStopsBoth() throws {
    engine.setTransitions(TransitionSettings(crossfadeMs: 1000))
    let tracks = try tones() + [track("third", try Tones.steady("cross-third", hz: 330, seconds: 3, amplitude: 0.3))]
    _ = render(tracks, seconds: 2.5)
    XCTAssertEqual(engine.snapshot().trackId, "high")
    engine.skip(to: 2)
    waitUntil("third") { engine.snapshot().trackId == "third" && engine.status == .playing }
    let samples = engine.player.renderOffline(seconds: 1)
    // Only the 330 Hz tone: at most 0.3 loud, nothing of the others mixed in.
    XCTAssertLessThan(samples.map(abs).max() ?? 0, 0.31)
  }

  func testTheFadeIsEasedAndHoldsLoudness() {
    XCTAssertEqual(Renderer.fadeGain(0), 0)
    XCTAssertEqual(Renderer.fadeGain(1), 1, accuracy: 1e-6)
    for step in 0...20 {
      let t = Double(step) / 20
      let fadingIn = Renderer.fadeGain(t)
      let fadingOut = Renderer.fadeGain(1 - t)
      XCTAssertEqual(fadingIn * fadingIn + fadingOut * fadingOut, 1, accuracy: 1e-5, "equal power at \(t)")
    }
    // Eased: quieter early in, louder late, than a plain equal-power fade.
    XCTAssertLessThan(Renderer.fadeGain(0.15), Float(sin(Double.pi / 2 * 0.15)))
    XCTAssertGreaterThan(Renderer.fadeGain(0.85), Float(sin(Double.pi / 2 * 0.85)))
  }

  func testRulesForWhatStaysGapless() {
    var one = track("1", Fixtures.missing)
    var two = track("2", Fixtures.missing)
    one.albumId = "x"
    two.albumId = "x"
    one.trackNumber = 4
    two.trackNumber = 5
    let settings = TransitionSettings(crossfadeMs: 3000)
    XCTAssertEqual(settings.crossfadeMs(from: one, to: two, repeatsTrack: false), 0, "next on the album")
    XCTAssertEqual(settings.crossfadeMs(from: two, to: one, repeatsTrack: false), 3000, "backwards")
    two.trackNumber = 12
    XCTAssertEqual(settings.crossfadeMs(from: one, to: two, repeatsTrack: false), 0, "numbers that skip")
    two.trackNumber = 3
    XCTAssertEqual(settings.crossfadeMs(from: one, to: two, repeatsTrack: false), 3000, "back a track")
    two.discNumber = 2
    two.trackNumber = 1
    XCTAssertEqual(settings.crossfadeMs(from: one, to: two, repeatsTrack: false), 0, "onto the next disc")
    XCTAssertEqual(settings.crossfadeMs(from: two, to: one, repeatsTrack: false), 3000, "back a disc")
    two.albumId = "y"
    XCTAssertEqual(settings.crossfadeMs(from: one, to: two, repeatsTrack: false), 3000, "another album")
    XCTAssertEqual(settings.crossfadeMs(from: one, to: one, repeatsTrack: true), 0, "repeat one")
    XCTAssertEqual(TransitionSettings(crossfadeMs: 3000, gaplessAlbums: false).crossfadeMs(from: one, to: two, repeatsTrack: false), 3000)
    XCTAssertEqual(TransitionSettings(crossfadeMs: 99_000).crossfadeMs, TransitionSettings.maxCrossfadeMs)
  }
}
