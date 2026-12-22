import AVFoundation

/// Silence at a file's edges that isn't the music: encoder padding, and what a
/// lossy codec smears around it. Encoders add silence before and after the
/// music. Many record how much (iTunSMPB, an MP4 edit list, a LAME header) and
/// `AVAudioFile` trims that, but plenty don't (ffmpeg, converters), some
/// record it wrong, and a file decoded and re-encoded (or saved as WAV)
/// carries its old padding as plain audio. So SYNQ doesn't trust any of it:
/// every file's edges are read when it opens, and what's found is trimmed.
///
/// What counts: near-silence at an edge, up to `maxSeconds`, then the codec's
/// smear beside it. Silence longer than that is the music's (a pause before
/// the next track) and stays, and music that starts or ends right at the edge
/// (a correctly trimmed gapless file) is left exactly as it is.
enum EdgeSilence {
  /// The most trimmed from one edge. Padding is under 150 ms even after a
  /// few transcodes; a pause meant to be heard is longer.
  static let maxSeconds = 0.4
  /// Less silence than this at an edge is the music's own waveform (a zero
  /// crossing), not padding, which is never under ~10 ms.
  static let minSeconds = 0.002
  /// About -66 dBFS: under it, encoder padding; music fading out sits above
  /// it until the last few milliseconds.
  static let threshold: Float = 0.0005
  /// Past the padding, a lossy codec smears the music's edge into a few
  /// milliseconds of faint sound (pre-echo before, ringing after). Sound this
  /// far under the music beside it (30 dB), within `smearSeconds` of the
  /// edge, is smear and goes too. A fade-out stays: its neighbors are as
  /// quiet as it is.
  static let smearBelow: Float = 0.0316
  static let smearSeconds = 0.03

  /// Frames to skip at the start and the end, in file frames.
  static func padding(of file: AVAudioFile) -> (start: AVAudioFramePosition, end: AVAudioFramePosition) {
    let rate = file.processingFormat.sampleRate
    let window = min(AVAudioFramePosition(rate * maxSeconds), file.length / 4)
    guard window > 0 else { return (0, 0) }
    defer { file.framePosition = 0 }
    let shortest = Int(rate * minSeconds)
    let smear = Int(rate * smearSeconds)
    let start = read(file, at: 0, frames: window).flatMap { buffer -> AVAudioFramePosition? in
      guard let first = firstLoud(in: buffer), first >= shortest else { return nil }
      let span = first..<min(first + smear, Int(buffer.frameLength))
      let music = peak(buffer, span) * smearBelow
      return AVAudioFramePosition(span.first { loudest(buffer, $0) > music } ?? first)
    } ?? 0
    let end = read(file, at: file.length - window, frames: window).flatMap { buffer -> AVAudioFramePosition? in
      guard let last = lastLoud(in: buffer), Int(buffer.frameLength) - 1 - last >= shortest else { return nil }
      let span = max(0, last - smear + 1)..<(last + 1)
      let music = peak(buffer, span) * smearBelow
      let edge = span.reversed().first { loudest(buffer, $0) > music } ?? last
      return AVAudioFramePosition(Int(buffer.frameLength) - 1 - edge)
    } ?? 0
    return (start, end)
  }

  /// The loudest channel at `frame`.
  private static func loudest(_ buffer: AVAudioPCMBuffer, _ frame: Int) -> Float {
    guard let channels = buffer.floatChannelData else { return 0 }
    var level: Float = 0
    for channel in 0..<Int(buffer.format.channelCount) {
      level = max(level, abs(channels[channel][frame]))
    }
    return level
  }

  private static func peak(_ buffer: AVAudioPCMBuffer, _ frames: Range<Int>) -> Float {
    frames.reduce(0) { max($0, loudest(buffer, $1)) }
  }

  private static func read(_ file: AVAudioFile, at position: AVAudioFramePosition, frames: AVAudioFramePosition) -> AVAudioPCMBuffer? {
    guard let buffer = AVAudioPCMBuffer(pcmFormat: file.processingFormat, frameCapacity: AVAudioFrameCount(frames)) else { return nil }
    file.framePosition = position
    do {
      try file.read(into: buffer, frameCount: AVAudioFrameCount(frames))
    } catch {
      return nil
    }
    return buffer.frameLength > 0 ? buffer : nil
  }

  /// The first frame any channel rises above `threshold`, or nil if the whole
  /// window is quiet (silence that long is kept).
  static func firstLoud(in buffer: AVAudioPCMBuffer) -> Int? {
    guard let channels = buffer.floatChannelData else { return nil }
    for frame in 0..<Int(buffer.frameLength) {
      for channel in 0..<Int(buffer.format.channelCount) where abs(channels[channel][frame]) > threshold {
        return frame
      }
    }
    return nil
  }

  /// The last frame any channel rises above `threshold`.
  static func lastLoud(in buffer: AVAudioPCMBuffer) -> Int? {
    guard let channels = buffer.floatChannelData else { return nil }
    for frame in (0..<Int(buffer.frameLength)).reversed() {
      for channel in 0..<Int(buffer.format.channelCount) where abs(channels[channel][frame]) > threshold {
        return frame
      }
    }
    return nil
  }
}
