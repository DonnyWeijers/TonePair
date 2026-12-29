import Foundation
import Testing

@testable import TonePairCore

@Suite
struct AnalyserTests {
  /// Sound of a guitar-like note: overtones that fall off, with a little hiss.
  private func pluck(_ f0: Double, overtones: Int, seconds: Double, gain: Double = 0.3) -> [Float] {
    var seed: UInt32 = 7
    return (0..<Int(seconds * 48000)).map { i in
      let t = Double(i) / 48000
      seed = seed &* 1_664_525 &+ 1_013_904_223
      let hiss = (Double(seed) / Double(UInt32.max) - 0.5) * 0.0004
      let tone = (1...overtones).reduce(0.0) { $0 + sin(2 * .pi * f0 * Double($1) * t) / Double($1) }
      return Float(gain * tone * exp(-t) + hiss)
    }
  }

  @Test func aToneReadsAsInABrowser() {
    // AnalyserNode: a sine of amplitude 1 on a bin gives 0.42 / 2 of the window, -13.56 dB
    let analyser = Analyser(rate: 48000)
    let sine = (0..<96000).map { Float(sin(2 * .pi * 750 * Double($0) / 48000)) } // bin 128
    var time: [Float] = []
    var power: [Double] = []
    for start in stride(from: 0, to: 60 * 1024, by: 1024) {
      time = Array(sine[start..<start + Analyser.size])
      power = analyser.spectrum(time)
    }
    #expect(abs(10 * log10(power[128]) + 13.56) < 0.01)
    #expect(10 * log10(power[140]) < -120)
  }

  @Test @MainActor func framesAreTheOnesOfTheWebsite() throws {
    let script = Script { _, _, _ in nil }
    try script.run(source("dist/measure.js"))
    try script.run("function web(p, t, hz) { return JSON.stringify(Measure.frameStats(0, JSON.parse(p).map((x) => 10 * Math.log10(x)), +hz, JSON.parse(t))) }")
    struct Web: Decodable {
      struct Note: Decodable { var f0, upper: Double }
      var level: Double, bands: [Double], centroid, rms, peak: Double, note: Note?
    }
    let chord = zip(pluck(110, overtones: 9, seconds: 0.4), zip(pluck(155.6, overtones: 9, seconds: 0.4), pluck(233, overtones: 9, seconds: 0.4))).map { $0 + $1.0 + $1.1 }
    var notes = 0
    for sound in [pluck(110, overtones: 3, seconds: 0.4), pluck(196, overtones: 30, seconds: 0.4), pluck(660, overtones: 5, seconds: 0.4), chord, [Float](repeating: 0, count: 19200)] {
      let analyser = Analyser(rate: 48000)
      let time = Array(sound.suffix(Analyser.size))
      _ = analyser.spectrum(time)
      let power = analyser.spectrum(time)
      let mine = Analyser.frame(power: power, binHz: analyser.binHz, time: time, ago: 0)
      let json = { (x: Any) throws -> String in String(decoding: try JSONSerialization.data(withJSONObject: x), as: UTF8.self) }
      let text = try #require(try script.call("web", [json(power), json(time.map(Double.init)), String(analyser.binHz)]))
      let web = try JSONDecoder().decode(Web.self, from: Data(text.utf8))
      func same(_ a: Double, _ b: Double) -> Bool { abs(a - b) <= 1e-6 * max(1, abs(b)) }
      #expect(same(mine.level, web.level) && same(mine.centroid, web.centroid) && same(mine.rms, web.rms) && same(mine.peak, web.peak))
      #expect(zip(mine.bands, web.bands).allSatisfy { same($0, $1) })
      #expect((mine.note == nil) == (web.note == nil))
      if let a = mine.note, let b = web.note {
        #expect(same(a.f0, b.f0) && same(a.upper, b.upper))
        notes += 1
      }
    }
    #expect(notes == 3)
  }

  @Test func theGraphComparesTwoSnapshots() throws {
    func curve(_ f0: Double, overtones: Int) -> Curve {
      let analyser = Analyser(rate: 48000)
      _ = analyser.add(pluck(f0, overtones: overtones, seconds: 0.4))
      return analyser.curve()
    }
    let (dark, bright) = (curve(110, overtones: 3), curve(110, overtones: 60))
    var graph = SoundGraph()
    graph.use("USB")
    func snapshot(_ curve: Curve, _ times: Int = 30) -> Bool {
      graph.begin()
      for _ in 0..<times { graph.add(curve) }
      return graph.finish()
    }
    #expect(snapshot(dark) && graph.a != nil && graph.b == nil && graph.change == nil)
    // the highest point is the note itself
    let top = try #require(graph.live?.points.indices.max { graph.live!.points[$0] < graph.live!.points[$1] })
    #expect((Curve.frequency(top - 1)...Curve.frequency(top + 2)).contains(110))
    #expect(abs(try #require(graph.a).bands.map { pow(10, $0 / 10) }.reduce(0, +) - 1) < 1e-6)
    #expect(snapshot(bright))
    let change = try #require(graph.change)
    #expect(change[3] > 10 && change[4] > 10 && change[0] < 0)
    // the next one moves B to A
    let b = graph.b
    #expect(snapshot(dark) && graph.a == b)
    // silence and a snapshot that is hardly played are refused, and change nothing
    let quiet = Curve(power: [Double](repeating: 0, count: Analyser.size / 2), binHz: 48000 / 8192)
    #expect(!snapshot(quiet) && !snapshot(dark, 3) && graph.a == b && graph.live != nil)
    graph.add(quiet)
    #expect(graph.live == nil)
    graph.paused = true
    graph.add(dark)
    #expect(graph.live == nil && !graph.recording)
    graph.use("USB")
    #expect(graph.a != nil)
    graph.use("Microphone")
    #expect(graph.a == nil && graph.b == nil)
  }

  @Test func aDifferenceThatRoundsToNothingHasNoSign() {
    #expect([-0.04, 0, 0.04, 0.06, -1.26].map(SoundGraph.signed) == ["0.0", "0.0", "0.0", "+0.1", "-1.3"])
    #expect(SoundGraph.text(-0.01) == "0.0")
  }

  @Test func aFrameComesPerHop() {
    let analyser = Analyser(rate: 48000)
    let frames = analyser.add([Float](repeating: 0.1, count: 1000)) + analyser.add([Float](repeating: 0.1, count: 1100))
    #expect(frames.count == 2)
    #expect(frames[1].ago == Double(52) / 48)
  }
}
