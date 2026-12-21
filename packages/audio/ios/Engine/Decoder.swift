import AVFoundation
import Foundation

/// Reads one audio file as the engine's format (32-bit float, stereo, at the
/// engine's rate). `AVAudioFile` trims the encoder padding a file records
/// (iTunSMPB, an MP4 edit list, a LAME or Xing header); `EdgeSilence` trims
/// it from lossy files that record none. Consecutive files join without
/// silence. Used only on the renderer's queue.
final class Decoder {
  let file: AVAudioFile
  let format: AVAudioFormat
  /// The part of the file that plays, in file frames: past the padding.
  private let start: AVAudioFramePosition
  private let end: AVAudioFramePosition
  /// Nil when the file is already in the engine's format.
  private let converter: AVAudioConverter?
  private let input: AVAudioPCMBuffer?
  /// Output frames handed out so far: the track position of the next read.
  private(set) var position: AVAudioFramePosition = 0
  private var finished = false

  /// The track's length in output frames (exact without conversion; to a
  /// frame with it). With conversion, the output runs on past it by the
  /// resampler's tail, which the next track overlaps.
  let length: AVAudioFramePosition

  init(url: URL, format: AVAudioFormat) throws {
    file = try AVAudioFile(forReading: url, commonFormat: .pcmFormatFloat32, interleaved: false)
    self.format = format
    let source = file.processingFormat
    guard file.length > 0, source.sampleRate > 0, source.channelCount > 0 else {
      throw DecoderError.empty
    }
    let padding = EdgeSilence.padding(of: file, url: url)
    start = padding.start
    end = file.length - padding.end
    file.framePosition = start
    if source.sampleRate == format.sampleRate, source.channelCount == format.channelCount {
      converter = nil
      input = nil
    } else {
      guard let converter = AVAudioConverter(from: source, to: format),
            let input = AVAudioPCMBuffer(pcmFormat: source, frameCapacity: 4096)
      else { throw DecoderError.unsupported }
      converter.sampleRateConverterQuality = AVAudioQuality.max.rawValue
      converter.sampleRateConverterAlgorithm = AVSampleRateConverterAlgorithm_Mastering
      // More than two channels fold down; one is copied to both.
      converter.downmix = source.channelCount > format.channelCount
      // Latency mode: the output runs `latency` frames late and ends with the
      // filter's full tail. Two files resampled this way and overlapped by
      // the tail sum to the two resampled as one, so a gapless change through
      // the resampler has no click.
      converter.primeMethod = .none
      self.converter = converter
      self.input = input
    }
    let ratio = format.sampleRate / source.sampleRate
    length = AVAudioFramePosition((Double(end - start) * ratio).rounded())
  }

  var durationMs: Double {
    Double(length) / format.sampleRate * 1000
  }

  /// Moves to a track position, in output frames.
  func seek(to frame: AVAudioFramePosition) {
    let clamped = min(max(frame, 0), length)
    let ratio = file.processingFormat.sampleRate / format.sampleRate
    file.framePosition = min(start + AVAudioFramePosition((Double(clamped) * ratio).rounded()), end)
    converter?.reset()
    position = clamped
    finished = clamped >= length
  }

  /// Up to `frames` frames, or nil at the end. A buffer shorter than asked
  /// for can still be followed by more.
  func read(_ frames: AVAudioFrameCount) throws -> AVAudioPCMBuffer? {
    guard !finished, let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: frames) else { return nil }
    if let converter, let input {
      var conversionError: NSError?
      var readError: Error?
      let file = file
      let end = end
      let status = converter.convert(to: buffer, error: &conversionError) { _, status in
        let remaining = end - file.framePosition
        if remaining <= 0 {
          status.pointee = .endOfStream
          return nil
        }
        do {
          try file.read(into: input, frameCount: AVAudioFrameCount(min(AVAudioFramePosition(input.frameCapacity), remaining)))
        } catch {
          readError = error
          status.pointee = .endOfStream
          return nil
        }
        if input.frameLength == 0 {
          status.pointee = .endOfStream
          return nil
        }
        status.pointee = .haveData
        return input
      }
      if let readError { throw readError }
      if status == .error { throw conversionError ?? DecoderError.unsupported }
      if status == .endOfStream { finished = true }
    } else {
      let remaining = end - file.framePosition
      guard remaining > 0 else {
        finished = true
        return nil
      }
      try file.read(into: buffer, frameCount: AVAudioFrameCount(min(AVAudioFramePosition(frames), remaining)))
      if file.framePosition >= end { finished = true }
    }
    guard buffer.frameLength > 0 else {
      finished = true
      return nil
    }
    position += AVAudioFramePosition(buffer.frameLength)
    return buffer
  }

  var isFinished: Bool { finished }
}

enum DecoderError: LocalizedError {
  case empty
  case unsupported

  var errorDescription: String? {
    switch self {
    case .empty: "The file has no audio."
    case .unsupported: "The file's audio format isn't supported."
    }
  }
}
