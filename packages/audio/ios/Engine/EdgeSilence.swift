import AVFoundation
import AudioToolbox

/// Encoder padding in lossy files that don't record it. An AAC or MP3 encoder
/// adds silence before and after the music; most write down how much
/// (iTunSMPB, an MP4 edit list, a LAME or Xing header) and `AVAudioFile` trims
/// it. Files from ffmpeg and many converters write nothing, so the padding
/// plays: tens of milliseconds at each edge, often more after a transcode,
/// and a clear gap between tracks that should run together.
///
/// For those files, near-silence at each edge is trimmed, up to `maxSeconds`.
/// Silence longer than that is the music's (a pause before the next track),
/// and stays. Lossless files and files that record their padding are left
/// alone: what they decode to is the recording.
enum EdgeSilence {
  /// The most trimmed from one edge. Padding is under 100 ms even after a
  /// couple of transcodes; a pause meant to be heard is longer.
  static let maxSeconds = 0.4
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
  static func padding(of file: AVAudioFile, url: URL) -> (start: AVAudioFramePosition, end: AVAudioFramePosition) {
    guard isLossy(file.fileFormat), !recordsPadding(url) else { return (0, 0) }
    let window = min(
      AVAudioFramePosition(file.processingFormat.sampleRate * maxSeconds),
      file.length / 4
    )
    guard window > 0 else { return (0, 0) }
    defer { file.framePosition = 0 }
    let smear = Int(file.processingFormat.sampleRate * smearSeconds)
    let start = read(file, at: 0, frames: window).flatMap { buffer -> AVAudioFramePosition? in
      guard let first = firstLoud(in: buffer) else { return nil }
      let span = first..<min(first + smear, Int(buffer.frameLength))
      let music = peak(buffer, span) * smearBelow
      return AVAudioFramePosition(span.first { loudest(buffer, $0) > music } ?? first)
    } ?? 0
    let end = read(file, at: file.length - window, frames: window).flatMap { buffer -> AVAudioFramePosition? in
      guard let last = lastLoud(in: buffer) else { return nil }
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

  /// Not PCM, ALAC, or FLAC, which have no encoder padding.
  static func isLossy(_ format: AVAudioFormat) -> Bool {
    switch format.streamDescription.pointee.mFormatID {
    case kAudioFormatLinearPCM, kAudioFormatAppleLossless, kAudioFormatFLAC: false
    default: true
    }
  }

  /// The file says how much padding it has (Core Audio's packet table, read
  /// from iTunSMPB, an edit list, or a LAME header).
  static func recordsPadding(_ url: URL) -> Bool {
    var id: AudioFileID?
    guard AudioFileOpenURL(url as CFURL, .readPermission, 0, &id) == noErr, let id else { return false }
    defer { AudioFileClose(id) }
    var table = AudioFilePacketTableInfo()
    var size = UInt32(MemoryLayout<AudioFilePacketTableInfo>.size)
    guard AudioFileGetProperty(id, kAudioFilePropertyPacketTableInfo, &size, &table) == noErr else { return false }
    return table.mPrimingFrames > 0 || table.mRemainderFrames > 0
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
