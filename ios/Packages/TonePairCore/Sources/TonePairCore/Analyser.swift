// The sound of the tone check as frames: what a browser's AnalyserNode gives the website (8192 samples, Blackman window, smoothing
// 0.6, decibels) and `frameStats` of src/tone/measure.ts over it. In Swift because the script is too slow for it without a JIT.
// AnalyserTests compares `frame` with the website's own code. Only measurements leave this file, never sound.

import Foundation

public struct Frame: Encodable, Sendable, Equatable {
  public struct Note: Encodable, Sendable, Equatable {
    public var f0: Double
    public var upper: Double
  }
  /// How long ago it was heard (ms), counted from the end of the sound it came from.
  public var ago: Double
  public var level: Double
  public var bands: [Double]
  public var centroid: Double
  public var rms: Double
  public var peak: Double
  public var note: Note?
}

/// Takes sound as it comes in and gives a frame per `hop` samples. For one thread at a time.
public final class Analyser {
  public static let size = 8192
  /// About the rate of a screen's animation at 48 kHz, which the smoothing on the website goes by.
  static let hop = 1024
  private static let smoothing = 0.6

  let binHz: Double
  private let rate: Double
  private var ring = [Float](repeating: 0, count: size)
  private var at = 0
  private var fresh = 0
  private var smooth = [Double](repeating: 0, count: size / 2)
  /// Blackman.
  private let window: [Double] = (0..<size).map { i in
    let x: Double = 2 * Double.pi * Double(i) / Double(size)
    return 0.42 - 0.5 * cos(x) + 0.08 * cos(2 * x)
  }
  private let fft = FFT(size)

  public init(rate: Double) {
    self.rate = rate
    binHz = rate / Double(Self.size)
  }

  public func add(_ samples: some Collection<Float>) -> [Frame] {
    var out: [Frame] = []
    var left = samples.count
    for sample in samples {
      ring[at] = sample.isFinite ? sample : 0
      at = (at + 1) % Self.size
      left -= 1
      fresh += 1
      guard fresh == Self.hop else { continue }
      fresh = 0
      let time = Array(ring[at...] + ring[..<at])
      out.append(Self.frame(power: spectrum(time), binHz: binHz, time: time, ago: Double(left) / rate * 1000))
    }
    return out
  }

  /// The spectrum of this moment, for the graph.
  public func curve() -> Curve { Curve(power: smooth.map { $0 * $0 }, binHz: binHz) }

  /// The smoothed power per bin.
  func spectrum(_ time: [Float]) -> [Double] {
    var re = [Double](repeating: 0, count: Self.size)
    for i in 0..<Self.size { re[i] = Double(time[i]) * window[i] }
    let magnitude = fft.magnitudes(re)
    for k in smooth.indices { smooth[k] = Self.smoothing * smooth[k] + (1 - Self.smoothing) * magnitude[k] / Double(Self.size) }
    return smooth.map { $0 * $0 }
  }

  // MARK: src/tone/measure.ts

  static let bands: [(Double, Double)] = [(80, 250), (250, 700), (700, 2000), (2000, 5000), (5000, 10000)]
  private static let (low, high) = (80.0, 10000.0)
  static let silent = -70.0
  private static let upperFloor = -28.0
  private static let (noteLow, noteHigh) = (70.0, 900.0)

  static func frame(power: [Double], binHz: Double, time: [Float], ago: Double) -> Frame {
    var bands = [Double](repeating: 0, count: 5)
    var (total, magnitude, weighted) = (0.0, 0.0, 0.0)
    for k in Int((low / binHz).rounded(.up))...min(Int(high / binHz), power.count - 1) {
      let p = power[k]
      let f = Double(k) * binHz
      total += p
      magnitude += p.squareRoot()
      weighted += p.squareRoot() * f
      if let j = Self.bands.firstIndex(where: { f >= $0.0 && f < $0.1 }) { bands[j] += p }
    }
    var (square, peak) = (0.0, 0.0)
    for sample in time {
      let x = Double(sample)
      square += x * x
      peak = max(peak, abs(x))
    }
    let level = 10 * log10(total + 1e-20)
    return Frame(
      ago: ago, level: level, bands: bands, centroid: magnitude > 0 ? weighted / magnitude : 0,
      rms: (square / Double(max(time.count, 1))).squareRoot(), peak: peak, note: level > silent ? note(power, binHz) : nil)
  }

  /// `noteIn`: the one note in the spectrum, or nil for a chord or noise.
  static func note(_ power: [Double], _ binHz: Double) -> Frame.Note? {
    func sum(_ from: Double, _ to: Double) -> Double {
      var s = 0.0
      var k = max(1, Int((from / binHz).rounded(.up)))
      let end = min(Int((to / binHz).rounded(.down)), power.count - 1)
      while k <= end {
        s += power[k]
        k += 1
      }
      return s
    }
    func lines(_ f: Double, _ n: Int) -> Double {
      var s = 0.0
      for h in 1...n { s += sum(f * Double(h) - 2 * binHz, f * Double(h) + 2 * binHz) }
      return s
    }
    let from = max(noteLow, 6 * binHz)
    var best = 0.0
    var f = from
    while f <= noteHigh {
      best = max(best, lines(f, 6))
      f += binHz / 2
    }
    guard best > 0 else { return nil }
    var (f0, claimed) = (0.0, 0.0)
    f = noteHigh
    while f >= from {
      let s = lines(f, 6)
      if s >= best * 0.9 {
        if s <= claimed { break }
        claimed = s
        f0 = f
      } else if f0 > 0 {
        break
      }
      f -= binHz / 2
    }
    if lines(f0, 4) < sum(f0 / 2, f0 * 4.5) * 0.7 { return nil }
    var (weight, mid) = (0.0, 0.0)
    for h in 1...4 {
      let line = f0 * Double(h) / binHz
      var k = max(0, Int((line - 2).rounded(.up)))
      while Double(k) <= line + 2, k < power.count {
        weight += power[k]
        mid += power[k] * Double(k) * binHz / Double(h)
        k += 1
      }
    }
    let all = sum(f0 / 2, high)
    return Frame.Note(f0: weight > 0 ? mid / weight : f0, upper: max(upperFloor, 10 * log10(sum(f0 * 4.5, high) / all + 1e-12)))
  }
}

/// A radix-2 transform of real sound.
private struct FFT {
  private let size: Int
  private let turned: [Int]
  private let (cosines, sines): ([Double], [Double])

  init(_ size: Int) {
    self.size = size
    let bits = size.trailingZeroBitCount
    turned = (0..<size).map { i in (0..<bits).reduce(0) { (sum: Int, bit: Int) -> Int in sum | (((i >> bit) & 1) << (bits - 1 - bit)) } }
    cosines = (0..<size / 2).map { cos(-2 * Double.pi * Double($0) / Double(size)) }
    sines = (0..<size / 2).map { sin(-2 * Double.pi * Double($0) / Double(size)) }
  }

  func magnitudes(_ input: [Double]) -> [Double] {
    var re = turned.map { input[$0] }
    var im = [Double](repeating: 0, count: size)
    re.withUnsafeMutableBufferPointer { re in
      im.withUnsafeMutableBufferPointer { im in
        var half = 1
        while half < size {
          let step = size / (2 * half)
          var start = 0
          while start < size {
            for k in 0..<half {
              let (wr, wi) = (cosines[k * step], sines[k * step])
              let (a, b) = (start + k, start + k + half)
              let (vr, vi) = (re[b] * wr - im[b] * wi, re[b] * wi + im[b] * wr)
              (re[b], im[b]) = (re[a] - vr, im[a] - vi)
              (re[a], im[a]) = (re[a] + vr, im[a] + vi)
            }
            start += 2 * half
          }
          half *= 2
        }
      }
    }
    return (0..<size / 2).map { (re[$0] * re[$0] + im[$0] * im[$0]).squareRoot() }
  }
}
