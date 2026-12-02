import AVFoundation
import CoreAudio
import Foundation
import MediaToolbox
import os

/// Applies an `Equalizer` to audio as it plays. The main thread sets the
/// equalizer; the audio thread picks it up at the start of its next buffer
/// (with a try-lock, so it never waits) and filters each channel through ten
/// peaking biquads and the preamp. Off (`nil`), audio passes through
/// untouched.
final class EqualizerProcessor: @unchecked Sendable {
  private static let bandCount = Equalizer.frequencies.count
  /// Values per band in `coefficients`, and per band and channel in `history`.
  private static let coefficientStride = 5
  private static let historyStride = 2

  // Shared with the main thread, under `lock`.
  private let lock = OSAllocatedUnfairLock()
  private var requested: Equalizer?
  private var requestedGeneration: UInt64 = 0

  // The audio thread's own (and `prepare`/`unprepare`, which never overlap it).
  private var appliedGeneration: UInt64 = .max
  private var active = false
  private var sampleRate: Double = 0
  private var channelCount = 0
  private var interleaved = false
  private var supported = false
  private var coefficients: UnsafeMutablePointer<Double>
  private var history: UnsafeMutablePointer<Double>?
  private var preampGain: Double = 1
  private var targetPreampGain: Double = 1

  /// Frames filtered so far (tests only; written on the audio thread).
  private(set) var framesProcessed = 0

  init(_ equalizer: Equalizer?) {
    requested = equalizer
    coefficients = .allocate(capacity: Self.bandCount * Self.coefficientStride)
    coefficients.initialize(repeating: 0, count: Self.bandCount * Self.coefficientStride)
  }

  deinit {
    coefficients.deallocate()
    history?.deallocate()
  }

  /// The equalizer to apply from the next buffer on; `nil` passes audio through.
  func set(_ equalizer: Equalizer?) {
    lock.withLock {
      requested = equalizer
      requestedGeneration &+= 1
    }
  }

  var equalizer: Equalizer? {
    lock.withLock { requested }
  }

  /// The tap's format. Only 32-bit float PCM is filtered (what AVPlayer hands
  /// a tap); anything else passes through.
  func prepare(sampleRate: Double, channels: Int, isFloat32: Bool, interleaved: Bool) {
    history?.deallocate()
    history = nil
    self.sampleRate = sampleRate
    channelCount = channels
    self.interleaved = interleaved
    supported = isFloat32 && channels > 0 && sampleRate > 0
    if supported {
      let count = channels * Self.bandCount * Self.historyStride
      let history = UnsafeMutablePointer<Double>.allocate(capacity: count)
      history.initialize(repeating: 0, count: count)
      self.history = history
    }
    // Coefficients depend on the sample rate: recompute on the next buffer.
    appliedGeneration = .max
  }

  func unprepare() {
    history?.deallocate()
    history = nil
    supported = false
  }

  /// Filters `buffers` in place. Runs on the audio thread: no allocation, no waiting.
  func process(_ buffers: UnsafeMutableAudioBufferListPointer, frames: Int) {
    guard supported, frames > 0, let history else { return }
    pickUpChanges(history)
    guard active else { return }

    let startGain = preampGain
    let endGain = targetPreampGain
    preampGain = endGain
    let bands = Self.bandCount
    let historyPerChannel = bands * Self.historyStride

    if interleaved {
      guard let buffer = buffers.first, let data = buffer.mData?.assumingMemoryBound(to: Float.self) else { return }
      let channels = min(channelCount, Int(buffer.mNumberChannels))
      for channel in 0..<channels {
        filter(
          data + channel, stride: channels, frames: frames,
          history: history + channel * historyPerChannel,
          startGain: startGain, endGain: endGain
        )
      }
    } else {
      for (channel, buffer) in buffers.enumerated() where channel < channelCount {
        guard let data = buffer.mData?.assumingMemoryBound(to: Float.self) else { continue }
        let available = Int(buffer.mDataByteSize) / MemoryLayout<Float>.size
        filter(
          data, stride: 1, frames: min(frames, available),
          history: history + channel * historyPerChannel,
          startGain: startGain, endGain: endGain
        )
      }
    }
    framesProcessed &+= frames
  }

  /// Takes a new equalizer from the main thread if there is one and the lock
  /// is free; otherwise keeps the current one until the next buffer.
  private func pickUpChanges(_ history: UnsafeMutablePointer<Double>) {
    var next: Equalizer??
    if let latest = lock.withLockIfAvailable({ () -> (Equalizer?, UInt64)? in
      requestedGeneration == appliedGeneration ? nil : (requested, requestedGeneration)
    }), let latest {
      next = .some(latest.0)
      appliedGeneration = latest.1
    }
    guard let next else { return }
    guard let equalizer = next, !equalizer.isFlat else {
      active = false
      return
    }
    if !active {
      // Starting from silence in the filters, so stale state can't click.
      history.update(repeating: 0, count: channelCount * Self.bandCount * Self.historyStride)
      preampGain = Self.linear(equalizer.preampDb)
    }
    for (band, frequency) in Equalizer.frequencies.enumerated() {
      let biquad = Biquad.peaking(frequency: frequency, gainDb: equalizer.gainsDb[band], sampleRate: sampleRate)
      let c = coefficients + band * Self.coefficientStride
      c[0] = biquad.b0
      c[1] = biquad.b1
      c[2] = biquad.b2
      c[3] = biquad.a1
      c[4] = biquad.a2
    }
    targetPreampGain = Self.linear(equalizer.preampDb)
    active = true
  }

  /// One channel through every band (transposed direct form II), with the
  /// preamp ramped across the buffer so a change never clicks.
  private func filter(
    _ data: UnsafeMutablePointer<Float>, stride: Int, frames: Int,
    history: UnsafeMutablePointer<Double>, startGain: Double, endGain: Double
  ) {
    let bands = Self.bandCount
    let step = frames > 1 ? (endGain - startGain) / Double(frames) : 0
    var gain = startGain
    for frame in 0..<frames {
      let index = frame * stride
      var sample = Double(data[index])
      for band in 0..<bands {
        let c = coefficients + band * Self.coefficientStride
        let z = history + band * Self.historyStride
        let output = c[0] * sample + z[0]
        z[0] = c[1] * sample - c[3] * output + z[1]
        z[1] = c[2] * sample - c[4] * output
        sample = output
      }
      gain += step
      data[index] = Float(sample * gain)
    }
  }

  private static func linear(_ db: Double) -> Double {
    pow(10, db / 20)
  }
}

// MARK: - The tap

/// Builds the audio mix that runs `processor` on an item's audio track.
/// Returns nil if Media Toolbox won't make a tap.
func equalizerAudioMix(trackID: CMPersistentTrackID, processor: EqualizerProcessor) -> AVAudioMix? {
  let clientInfo = Unmanaged.passRetained(processor).toOpaque()
  var callbacks = MTAudioProcessingTapCallbacks(
    version: kMTAudioProcessingTapCallbacksVersion_0,
    clientInfo: clientInfo,
    init: tapInit,
    finalize: tapFinalize,
    prepare: tapPrepare,
    unprepare: tapUnprepare,
    process: tapProcess
  )
  var tap: MTAudioProcessingTap?
  let status = MTAudioProcessingTapCreate(kCFAllocatorDefault, &callbacks, kMTAudioProcessingTapCreationFlag_PostEffects, &tap)
  guard status == noErr, let tap else {
    // `finalize` never runs without a tap, so the retain is ours to undo.
    Unmanaged<EqualizerProcessor>.fromOpaque(clientInfo).release()
    return nil
  }
  let parameters = AVMutableAudioMixInputParameters()
  parameters.trackID = trackID
  parameters.audioTapProcessor = tap
  let mix = AVMutableAudioMix()
  mix.inputParameters = [parameters]
  return mix
}

private func processor(of tap: MTAudioProcessingTap) -> EqualizerProcessor {
  Unmanaged<EqualizerProcessor>.fromOpaque(MTAudioProcessingTapGetStorage(tap)).takeUnretainedValue()
}

private let tapInit: MTAudioProcessingTapInitCallback = { _, clientInfo, storageOut in
  // Keeps the retain taken in `equalizerAudioMix` until `finalize`.
  storageOut.pointee = clientInfo
}

private let tapFinalize: MTAudioProcessingTapFinalizeCallback = { tap in
  Unmanaged<EqualizerProcessor>.fromOpaque(MTAudioProcessingTapGetStorage(tap)).release()
}

private let tapPrepare: MTAudioProcessingTapPrepareCallback = { tap, _, format in
  let description = format.pointee
  let flags = description.mFormatFlags
  processor(of: tap).prepare(
    sampleRate: description.mSampleRate,
    channels: Int(description.mChannelsPerFrame),
    isFloat32: description.mFormatID == kAudioFormatLinearPCM
      && flags & kAudioFormatFlagIsFloat != 0
      && description.mBitsPerChannel == 32,
    interleaved: flags & kAudioFormatFlagIsNonInterleaved == 0
  )
}

private let tapUnprepare: MTAudioProcessingTapUnprepareCallback = { tap in
  processor(of: tap).unprepare()
}

private let tapProcess: MTAudioProcessingTapProcessCallback = { tap, frameCount, _, bufferList, frameCountOut, flagsOut in
  let status = MTAudioProcessingTapGetSourceAudio(tap, frameCount, bufferList, flagsOut, nil, frameCountOut)
  guard status == noErr else { return }
  processor(of: tap).process(UnsafeMutableAudioBufferListPointer(bufferList), frames: Int(frameCountOut.pointee))
}
