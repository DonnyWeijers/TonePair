// The live graph of "Check my tone": the spectrum as it sounds now, and two snapshots of three seconds to compare. The website's side of
// this is in src/audio.ts. The snapshots stay in memory, so a knob can be turned on the tone card between A and B.

import Foundation

/// The spectrum of one moment.
public struct Curve: Sendable, Equatable {
  public static let count = 160
  /// The power at each point, from 40 Hz to 16 kHz in equal steps for the ear.
  let points: [Double]
  /// The power per band of the tone check.
  let bands: [Double]
  /// Somebody plays.
  let loud: Bool

  /// The frequency where point `i` starts.
  public static func frequency(_ i: Int) -> Double { 40 * pow(400, Double(i) / Double(count)) }

  init(power: [Double], binHz: Double) {
    points = (0..<Self.count).map { i in
      let start = Int((Self.frequency(i) / binHz).rounded())
      let end = min(max(start + 1, Int((Self.frequency(i + 1) / binHz).rounded())), power.count)
      return start < end ? power[start..<end].max() ?? 0 : 0
    }
    bands = Analyser.bands.map { low, high in
      let from = Int((low / binHz).rounded(.up))
      let to = min(Int((high / binHz).rounded(.up)), power.count)
      return from < to ? power[from..<to].reduce(0, +) : 0
    }
    loud = 10 * log10(bands.reduce(0, +) + 1e-20) > Analyser.silent
  }
}

public struct SoundGraph: Sendable, Equatable {
  /// A line of the graph and its row of numbers, both in dB. The bands are shares of the whole, so playing louder changes nothing there.
  public struct Trace: Sendable, Equatable {
    public let points: [Double]
    public let bands: [Double]

    fileprivate init(_ points: [Double], _ shares: [Double]) {
      self.points = points.map { 10 * log10($0 + 1e-12) }
      bands = shares.map { 10 * log10($0 + 1e-12) }
    }
  }
  /// What a snapshot has heard so far.
  private struct Take: Equatable {
    var points = [Double](repeating: 0, count: Curve.count)
    var shares = [Double](repeating: 0, count: Analyser.bands.count)
    var loud = 0
    var all = 0
  }

  /// The lowest and highest frequency of each band (Hz), in the order of `Trace.bands`.
  public static let ranges = Analyser.bands

  /// A level in dB as text: one decimal, and never "-0.0".
  public static func text(_ level: Double) -> String {
    let text = String(format: "%.1f", level)
    return text == "-0.0" ? "0.0" : text
  }
  /// A difference in dB as text: with a plus when it is more, and no sign when it rounds to nothing.
  public static func signed(_ change: Double) -> String { (change >= 0.05 ? "+" : "") + text(change) }

  /// Nil while nobody plays.
  public private(set) var live: Trace?
  public private(set) var a: Trace?
  public private(set) var b: Trace?
  /// The live line stands still. A snapshot still listens.
  public var paused = false
  private var take: Take?
  private var input = ""

  public init() {}

  public var recording: Bool { take != nil }

  /// `show` false leaves the live line as it is; a snapshot hears every curve.
  public mutating func add(_ curve: Curve, show: Bool = true) {
    let whole = curve.bands.reduce(0, +)
    let shares = curve.bands.map { $0 / max(whole, 1e-20) }
    if show, !paused { live = curve.loud ? Trace(curve.points, shares) : nil }
    guard take != nil else { return }
    take!.all += 1
    guard curve.loud else { return }
    take!.loud += 1
    for i in curve.points.indices { take!.points[i] += curve.points[i] }
    for i in shares.indices { take!.shares[i] += shares[i] }
  }

  public mutating func begin() { take = Take() }
  public mutating func cancel() { take = nil }

  /// Keeps the snapshot as A, then as B. With both there, B becomes A. False when there was too little to hear.
  public mutating func finish() -> Bool {
    guard let done = take else { return false }
    take = nil
    guard done.loud >= 5, done.loud * 4 >= done.all else { return false }
    let n = Double(done.loud)
    let trace = Trace(done.points.map { $0 / n }, done.shares.map { $0 / n })
    if a == nil {
      a = trace
    } else {
      if let b { a = b }
      b = trace
    }
    return true
  }

  /// The input that is heard from now on. Two inputs sound different, so snapshots of another one go.
  public mutating func use(_ name: String) {
    live = nil
    paused = false
    guard name != input else { return }
    if !input.isEmpty { (a, b, take) = (nil, nil, nil) }
    input = name
  }

  /// How much more (or less) B has in each band; nil until both are there.
  public var change: [Double]? {
    guard let a, let b else { return nil }
    return zip(b.bands, a.bands).map { $0 - $1 }
  }
}
