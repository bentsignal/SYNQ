import AVFoundation
import XCTest

@testable import SynqAudioEngine

/// Audible fixtures for offline rendering: one continuous tone cut into
/// tracks at exact sample positions, so any gap or overlap at a track change
/// shows up in the rendered output.
enum Tones {
  enum Encoding: String {
    case wav
    case aac
    /// AAC with nothing recording its padding (raw ADTS), like files from
    /// ffmpeg and many converters.
    case aacUnmarked
    case alac
    case flac

    var fileExtension: String {
      switch self {
      case .wav: "wav"
      case .aac, .alac: "m4a"
      case .flac: "flac"
      case .aacUnmarked: "aac"
      }
    }

    func settings(sampleRate: Double, channels: Int) -> [String: Any] {
      var settings: [String: Any] = [AVSampleRateKey: sampleRate, AVNumberOfChannelsKey: channels]
      switch self {
      case .wav:
        settings[AVFormatIDKey] = kAudioFormatLinearPCM
        settings[AVLinearPCMBitDepthKey] = 16
        settings[AVLinearPCMIsFloatKey] = false
        settings[AVLinearPCMIsBigEndianKey] = false
      case .aac, .aacUnmarked:
        settings[AVFormatIDKey] = kAudioFormatMPEG4AAC
        settings[AVEncoderBitRateKey] = 256_000
      case .alac:
        settings[AVFormatIDKey] = kAudioFormatAppleLossless
        settings[AVEncoderBitDepthHintKey] = 16
      case .flac:
        settings[AVFormatIDKey] = kAudioFormatFLAC
        settings[AVEncoderBitDepthHintKey] = 16
      }
      return settings
    }
  }

  static let amplitude = 0.5
  static let lowHz = 300.0
  static let highHz = 700.0

  /// A tone rising from `lowHz` to `highHz` over the whole album, cut into
  /// `count` tracks of `seconds` each. `padded` adds silence the file doesn't
  /// mark (50 ms before, 30 ms after), like a lossy file decoded to WAV.
  static func album(
    _ name: String,
    encoding: Encoding,
    sampleRate: Double = 44_100,
    channels: Int = 2,
    count: Int = 3,
    seconds: Double = 1.0,
    padded: Bool = false
  ) throws -> [URL] {
    let framesPerTrack = Int(seconds * sampleRate)
    let lead = padded ? Int(0.05 * sampleRate) : 0
    let tail = padded ? Int(0.03 * sampleRate) : 0
    let total = Double(framesPerTrack * count)
    let rise = (highHz - lowHz) / (total / sampleRate)
    return try (0..<count).map { index in
      let url = Fixtures.directory.appendingPathComponent("\(name)-\(index + 1).\(encoding.fileExtension)")
      if FileManager.default.fileExists(atPath: url.path) { return url }
      let file = try AVAudioFile(
        forWriting: url,
        settings: encoding.settings(sampleRate: sampleRate, channels: channels),
        commonFormat: .pcmFormatFloat32,
        interleaved: false
      )
      let written = lead + framesPerTrack + tail
      let buffer = AVAudioPCMBuffer(pcmFormat: file.processingFormat, frameCapacity: AVAudioFrameCount(written))!
      buffer.frameLength = AVAudioFrameCount(written)
      for channel in 0..<channels {
        buffer.floatChannelData![channel].update(repeating: 0, count: written)
      }
      for frame in 0..<framesPerTrack {
        let t = Double(index * framesPerTrack + frame) / sampleRate
        let value = Float(amplitude * sin(2 * .pi * (lowHz * t + rise / 2 * t * t)))
        for channel in 0..<channels { buffer.floatChannelData![channel][lead + frame] = value }
      }
      try file.write(from: buffer)
      return url
    }
  }

  /// A steady tone (equalizer and crossfade tests).
  static func steady(_ name: String, hz: Double, seconds: Double, amplitude: Double = 0.1) throws -> URL {
    let url = Fixtures.directory.appendingPathComponent("\(name).wav")
    if FileManager.default.fileExists(atPath: url.path) { return url }
    let sampleRate = 48_000.0
    let file = try AVAudioFile(
      forWriting: url,
      settings: Encoding.wav.settings(sampleRate: sampleRate, channels: 2),
      commonFormat: .pcmFormatFloat32,
      interleaved: false
    )
    let frames = Int(seconds * sampleRate)
    let buffer = AVAudioPCMBuffer(pcmFormat: file.processingFormat, frameCapacity: AVAudioFrameCount(frames))!
    buffer.frameLength = AVAudioFrameCount(frames)
    for frame in 0..<frames {
      let value = Float(amplitude * sin(2 * .pi * hz * Double(frame) / sampleRate))
      buffer.floatChannelData![0][frame] = value
      buffer.floatChannelData![1][frame] = value
    }
    try file.write(from: buffer)
    return url
  }
}

/// What rendered output sounds like between its first and last sound.
struct Continuity {
  /// Sounding length, in seconds.
  var seconds: Double
  /// The largest step between neighboring samples.
  var maxStep: Float
  /// The longest run of silence inside the sound, in samples.
  var longestSilence: Int

  init(_ samples: [Float], sampleRate: Double, silence: Float = 0.004) {
    let loud: Float = 0.02
    let first = samples.firstIndex { abs($0) > loud } ?? 0
    let last = samples.lastIndex { abs($0) > loud } ?? 0
    seconds = Double(last - first) / sampleRate
    var maxStep: Float = 0
    var longest = 0
    var run = 0
    if last > first {
      for index in (first + 1)...last {
        maxStep = max(maxStep, abs(samples[index] - samples[index - 1]))
        if abs(samples[index]) < silence {
          run += 1
          longest = max(longest, run)
        } else {
          run = 0
        }
      }
    }
    self.maxStep = maxStep
    longestSilence = longest
  }
}

func rms(_ samples: ArraySlice<Float>) -> Double {
  guard !samples.isEmpty else { return 0 }
  return (samples.reduce(0.0) { $0 + Double($1) * Double($1) } / Double(samples.count)).squareRoot()
}

/// Renders offline instead of to the speakers: playback moves only as the
/// test renders, so the output can be checked sample by sample.
@MainActor
class OfflineEngineTestCase: EngineTestCase {
  override var playerOptions: Renderer.Options { Renderer.Options(offline: true) }

  var sampleRate: Double { engine.player.sampleRate }

  /// Plays `tracks` from the start and renders `seconds` of output.
  func render(_ tracks: [Track], seconds: Double, file: StaticString = #filePath, line: UInt = #line) -> [Float] {
    engine.setQueue(tracks, play: true)
    waitForStatus(.playing, file: file, line: line)
    return engine.player.renderOffline(seconds: seconds)
  }

  /// The tracks of an album fixture, numbered as one album.
  func albumTracks(_ urls: [URL], album: String = "album") -> [Track] {
    urls.enumerated().map { index, url in
      var track = track("\(album)-\(index + 1)", url)
      track.albumId = album
      track.trackNumber = index + 1
      return track
    }
  }

  /// The steepest a sample can change for the album tone at `sampleRate`, with room for lossy codecs.
  func smoothStep(lossy: Bool) -> Float {
    let slope = Float(Tones.amplitude * 2 * .pi * Tones.highHz / sampleRate)
    return slope * (lossy ? 1.6 : 1.15)
  }
}
