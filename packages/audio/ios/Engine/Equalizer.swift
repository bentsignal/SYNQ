import Foundation

/// A ten-band graphic equalizer setting: a gain per band and a preamp, all in
/// decibels. `nil` where a track takes one means flat (no processing).
public struct Equalizer: Equatable, Sendable {
  /// Each band's center, in hertz: one octave apart.
  public static let frequencies: [Double] = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000]
  /// What a band or the preamp can be set to.
  public static let range: ClosedRange<Double> = -12...12

  public var preampDb: Double
  /// One per band, in `frequencies` order.
  public var gainsDb: [Double]

  /// Values outside `range` are clamped; missing bands are flat, extra ones dropped.
  public init(preampDb: Double = 0, gainsDb: [Double]) {
    self.preampDb = Self.clamp(preampDb)
    self.gainsDb = Self.frequencies.indices.map { index in
      index < gainsDb.count ? Self.clamp(gainsDb[index]) : 0
    }
  }

  public var isFlat: Bool {
    preampDb == 0 && gainsDb.allSatisfy { $0 == 0 }
  }

  /// How far the bands together lift the loudest frequency, in decibels (0
  /// when nothing is boosted). Neighboring bands overlap, so this can be more
  /// than any one band's gain.
  func headroomDb(sampleRate: Double) -> Double {
    let filters = zip(Self.frequencies, gainsDb).map { frequency, gain in
      Biquad.peaking(frequency: frequency, gainDb: gain, sampleRate: sampleRate)
    }
    guard filters.contains(where: { $0 != .identity }) else { return 0 }
    let top = min(20_000, sampleRate * 0.49)
    // Each band's center, and every 1/24 octave from 20 Hz between them: where
    // bands overlap, the sum peaks within a few hundredths of a decibel of a
    // point checked.
    let grid = sequence(first: 20.0) { $0 * Self.stepRatio }.prefix { $0 <= top }
    var highest = 0.0
    for frequency in Self.frequencies.filter({ $0 <= top }) + grid {
      highest = max(highest, filters.reduce(0) { $0 + $1.responseDb(at: frequency, sampleRate: sampleRate) })
    }
    return highest
  }

  /// The gain applied to the whole signal: the preamp, less the headroom the
  /// bands need, so a curve changes the balance of a loud master without
  /// pushing it past full scale.
  func outputGainDb(sampleRate: Double) -> Double {
    preampDb - headroomDb(sampleRate: sampleRate)
  }

  private static let stepRatio = pow(2, 1.0 / 24)

  private static func clamp(_ value: Double) -> Double {
    value.isFinite ? min(max(value, range.lowerBound), range.upperBound) : 0
  }
}

/// RBJ "Audio EQ Cookbook" peaking filter, normalized (a0 = 1).
struct Biquad: Equatable {
  var b0: Double
  var b1: Double
  var b2: Double
  var a1: Double
  var a2: Double

  static let identity = Biquad(b0: 1, b1: 0, b2: 0, a1: 0, a2: 0)

  /// One octave wide, so neighboring bands meet without gaps.
  static let octaveQ = 1.41

  static func peaking(frequency: Double, gainDb: Double, q: Double = octaveQ, sampleRate: Double) -> Biquad {
    // A band at or past Nyquist can't be represented: leave it out.
    guard gainDb != 0, sampleRate > 0, frequency < sampleRate * 0.45 else { return .identity }
    let a = pow(10, gainDb / 40)
    let w0 = 2 * Double.pi * frequency / sampleRate
    let alpha = sin(w0) / (2 * q)
    let cosW0 = cos(w0)
    let a0 = 1 + alpha / a
    return Biquad(
      b0: (1 + alpha * a) / a0,
      b1: (-2 * cosW0) / a0,
      b2: (1 - alpha * a) / a0,
      a1: (-2 * cosW0) / a0,
      a2: (1 - alpha / a) / a0
    )
  }

  /// The filter's gain at `frequency`, in decibels (for tests).
  func responseDb(at frequency: Double, sampleRate: Double) -> Double {
    let w = 2 * Double.pi * frequency / sampleRate
    func magnitude(_ c0: Double, _ c1: Double, _ c2: Double) -> Double {
      let re = c0 + c1 * cos(-w) + c2 * cos(-2 * w)
      let im = c1 * sin(-w) + c2 * sin(-2 * w)
      return (re * re + im * im).squareRoot()
    }
    return 20 * log10(magnitude(b0, b1, b2) / magnitude(1, a1, a2))
  }
}
