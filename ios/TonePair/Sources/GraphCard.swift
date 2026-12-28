// The live graph under "Check my tone": the sound of now with the snapshots A and B, and what differs per band. What is measured
// is in the package (SoundGraph.swift). It only shows: nothing here turns a knob or keeps a tone.

import SwiftUI
import TonePairCore

@Observable @MainActor
final class GraphModel {
  private(set) var sound = SoundGraph()
  private(set) var status = Status(text: "", kind: "")
  /// The numbers of now, which change twice a second at most: faster than that nobody can read them.
  private(set) var bands: [Double]?
  /// Unfolded. While it is closed nothing is drawn or kept.
  var open = false
  /// At most two pictures a second.
  @ObservationIgnored var calm = false
  @ObservationIgnored private var drawn = Date.distantPast
  @ObservationIgnored private var counted = Date.distantPast
  @ObservationIgnored private var timer: Task<Void, Never>?

  func heard(_ curve: Curve) {
    guard open else { return }
    let now = Date()
    let show = !calm || now.timeIntervalSince(drawn) >= 0.5
    guard show || sound.recording else { return }
    if show { drawn = now }
    sound.add(curve, show: show)
    guard now.timeIntervalSince(counted) >= 0.5 else { return }
    counted = now
    bands = sound.live?.bands
  }

  func use(_ input: String) {
    guard !input.isEmpty else { return }
    let (had, was) = (sound.a != nil, sound.recording)
    sound.use(input)
    bands = nil
    if was, !sound.recording { timer?.cancel() }
    if (had && sound.a == nil) || (was && !sound.recording) { status = Status(text: "", kind: "") }
  }

  func pause() { sound.paused.toggle() }

  func snapshot() {
    guard !sound.recording else { return }
    timer?.cancel()
    sound.begin()
    say("snap.recording")
    timer = Task { [weak self] in
      try? await Task.sleep(for: .seconds(3))
      guard !Task.isCancelled, let self else { return }
      if self.sound.finish() {
        self.say("snap.saved", "ok", ["which": self.sound.b == nil ? "A" : "B"])
      } else {
        self.say("check.silence", "err")
      }
    }
  }

  /// The graph is gone from the screen: half a snapshot is none.
  func stop() {
    timer?.cancel()
    guard sound.recording else { return }
    sound.cancel()
    status = Status(text: "", kind: "")
  }

  private func say(_ key: String, _ kind: String = "", _ values: [String: Any] = [:]) {
    status = Status(text: t(key, values), kind: kind)
    AccessibilityNotification.Announcement(status.text).post()
  }
}

struct GraphCard: View {
  @Environment(\.accessibilityReduceMotion) private var still
  @Bindable var graph: GraphModel
  let input: String

  private static let ids = ["low", "lowmid", "mid", "high", "presence"]

  var body: some View {
    DisclosureGroup(isExpanded: $graph.open) {
      VStack(alignment: .leading, spacing: 12) {
        note(t("audio.sub"))
        plot
        legend
        Button(t("snap.btn")) { graph.snapshot() }.buttonStyle(.second).disabled(graph.sound.recording)
        StatusLine(status: graph.status)
        Button(t(graph.sound.paused ? "audio.resume" : "audio.freeze")) { graph.pause() }.buttonStyle(.small(.leading))
        ForEach(Array(Self.ids.enumerated()), id: \.element) { n, id in row(n, id) }
        if graph.sound.a != nil { note(t(graph.sound.b == nil ? "snap.noteA" : "snap.noteAB")) }
        note(t("audio.plotNote"))
      }
      .padding(.top, 8)
      .onAppear { graph.calm = still }
      .onDisappear { graph.stop() }
    } label: {
      Text(t("app.graph")).font(.headline).foregroundStyle(Theme.text).frame(minHeight: 44)
    }
    .card()
    .onChange(of: input, initial: true) { graph.use(input) }
    .onChange(of: still) { graph.calm = still }
  }

  private func note(_ text: String) -> some View { Text(text).font(.footnote).foregroundStyle(Theme.secondary) }

  // MARK: the numbers

  private func row(_ n: Int, _ id: String) -> some View {
    let range = SoundGraph.ranges[n]
    let change = graph.sound.change?[n]
    return VStack(alignment: .leading, spacing: 2) {
      HStack(alignment: .firstTextBaseline) {
        Text(t("band.\(id)"))
        Spacer(minLength: 8)
        if let change {
          Text((change > 0 ? "+" : "") + number(change) + " dB").font(.value(15, .subheadline))
            .foregroundStyle(abs(change) < 1.5 ? Theme.text : change > 0 ? Theme.verified : Theme.accentText)
        }
      }
      Text("\(hertz(range.0))–\(hertz(range.1)) Hz · \(t("bandKnob.\(id)"))").font(.caption).foregroundStyle(Theme.secondary)
      Text("\(t("bands.thNow")) \(number(graph.bands?[n]))   A \(number(graph.sound.a?.bands[n]))   B \(number(graph.sound.b?.bands[n]))")
        .font(.value(12, .caption)).foregroundStyle(Theme.secondary)
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .accessibilityElement(children: .combine)
  }

  private func number(_ value: Double?) -> String { value.map { String(format: "%.1f", $0) } ?? "–" }
  private func hertz(_ f: Double) -> String { f >= 1000 ? "\(Int(f / 1000))k" : "\(Int(f))" }

  // MARK: the graph

  private var legend: some View {
    HStack(spacing: 16) {
      mark(t("bands.thNow"), Theme.accent, [])
      if graph.sound.a != nil { mark("A", Theme.text, [5, 4]) }
      if graph.sound.b != nil { mark("B", .blue, []) }
    }
    .font(.footnote).foregroundStyle(Theme.secondary)
  }

  private func mark(_ name: String, _ color: Color, _ dash: [CGFloat]) -> some View {
    HStack(spacing: 6) {
      Path { path in
        path.move(to: CGPoint(x: 0, y: 5))
        path.addLine(to: CGPoint(x: 22, y: 5))
      }
      .stroke(color, style: StrokeStyle(lineWidth: 2, dash: dash))
      .frame(width: 22, height: 10)
      .accessibilityHidden(true)
      Text(name)
    }
  }

  private var plot: some View {
    Canvas { context, size in
      let left = 30.0
      let bottom = 20.0
      func x(_ f: Double) -> Double { left + log(f / 40) / log(400) * (size.width - left - 4) }
      func y(_ db: Double) -> Double { 6 + min(1, max(0, -db / 100)) * (size.height - bottom - 6) }
      func label(_ text: String, _ point: CGPoint) {
        context.draw(Text(text).font(.system(size: 11)).foregroundStyle(Theme.secondary), at: point)
      }
      var grid = Path()
      for db in [-20.0, -40, -60, -80] {
        grid.move(to: CGPoint(x: left, y: y(db)))
        grid.addLine(to: CGPoint(x: size.width - 4, y: y(db)))
        label("\(Int(db))", CGPoint(x: 13, y: y(db)))
      }
      for f in [100.0, 500, 2000, 10000] {
        grid.move(to: CGPoint(x: x(f), y: 6))
        grid.addLine(to: CGPoint(x: x(f), y: size.height - bottom))
        label(hertz(f), CGPoint(x: x(f), y: size.height - 8))
      }
      context.stroke(grid, with: .color(Theme.line), lineWidth: 1)
      func line(_ trace: SoundGraph.Trace?, _ color: Color, _ dash: [CGFloat] = []) {
        guard let trace else { return }
        var path = Path()
        path.addLines(trace.points.enumerated().map { i, db in CGPoint(x: x(Curve.frequency(i)), y: y(db)) })
        context.stroke(path, with: .color(color), style: StrokeStyle(lineWidth: 2, lineJoin: .round, dash: dash))
      }
      line(graph.sound.a, Theme.text, [5, 4])
      line(graph.sound.b, .blue)
      line(graph.sound.live, Theme.accent)
    }
    .frame(height: 190)
    .accessibilityElement()
    .accessibilityLabel(t("audio.canvas"))
  }
}
