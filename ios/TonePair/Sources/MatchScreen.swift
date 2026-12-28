// "Check my tone": the meter that compares what is played with the tone that was kept, the measurement to keep one, and the loop
// that turns the tone knobs. Everything it says and offers comes from src/native/check.ts.

import SwiftUI
import TonePairCore
import UniformTypeIdentifiers

struct MatchScreen: View {
  @Environment(AppModel.self) private var model
  @Environment(\.accessibilityReduceMotion) private var still
  @Environment(\.dismiss) private var dismiss
  @Environment(\.scenePhase) private var scene
  @State private var choosing = false

  var body: some View {
    ScrollView {
      VStack(spacing: 16) {
        if let check = model.check { content(check) } else { ProgressView().padding(40) }
      }
      .padding(16)
      .frame(maxWidth: 640)
      .frame(maxWidth: .infinity)
    }
    #if DEBUG
      .defaultScrollAnchor(UserDefaults.standard.string(forKey: "screen") == "checkgraph" ? .bottom : nil)
    #endif
    .background(Theme.background)
    .navigationTitle(model.check?.song ?? t("match.title"))
    .navigationBarTitleDisplayMode(.inline)
    .toolbar { DoneButton() }
    .onAppear { model.act("checkStart") }
    .onDisappear { model.act("checkStop") }
    // a phone in the pocket does not listen
    .onChange(of: scene) {
      if scene == .background { model.act("checkStop") } else if scene == .active, model.check == nil { model.act("checkStart") }
    }
    .onChange(of: model.check?.meter.settled) {
      if let said = model.check?.meter.said, !said.isEmpty { AccessibilityNotification.Announcement(said).post() }
    }
    .fileImporter(isPresented: $choosing, allowedContentTypes: [.audio]) { result in
      guard case .success(let url) = result else { return }
      Task { await model.useRecording(url) }
    }
  }

  @ViewBuilder private func content(_ check: CheckView) -> some View {
    if let fail = check.fail {
      failure(fail)
    } else if !check.listening {
      ProgressView().padding(40)
    } else if check.solo {
      note(t("match.solo"))
      Button(t("match.toRhythm")) { model.act("checkRhythm") }.buttonStyle(.main)
      GraphCard(graph: model.graph, input: check.input)
    } else if !check.running.isEmpty {
      running(check)
    } else {
      if check.reference {
        Meter(meter: check.meter)
        actions(check.meter)
      } else if check.result == nil {
        note(check.noRef)
      }
      if let result = check.result { outcome(result) }
      StatusLine(status: check.status)
      tools(check)
      GraphCard(graph: model.graph, input: check.input)
    }
  }

  private func note(_ text: String) -> some View { Text(text).foregroundStyle(Theme.secondary).frame(maxWidth: .infinity, alignment: .leading) }

  // MARK: after the meter

  @ViewBuilder private func actions(_ meter: CheckView.Meter) -> some View {
    if let next = meter.try {
      Button { model.act("checkTry") } label: {
        VStack(spacing: 2) {
          Text(next.label)
          Text(next.note).font(.caption).opacity(0.8)
        }
      }
      .buttonStyle(.main).disabled(!next.ready || model.locked)
    }
    if !meter.hint.isEmpty { note(meter.hint) }
    if meter.matched { Button(t("match.remember"), action: save).buttonStyle(.main) }
    if !meter.stuck.isEmpty {
      VStack(alignment: .leading, spacing: 10) {
        Text(meter.stuck).font(.headline)
        Text(t("match.stuckNote")).font(.subheadline).foregroundStyle(Theme.secondary)
        Button(t("match.keep")) { dismiss() }.buttonStyle(.main)
        Button(t("match.saveMine"), action: save).buttonStyle(.second)
        if meter.again { Button(t("match.again")) { model.act("checkAgain") }.buttonStyle(.second) }
      }
      .card()
    }
  }

  private func save() { model.sheet = .save }

  // MARK: measuring and the loop

  private func running(_ check: CheckView) -> some View {
    VStack(spacing: 16) {
      Image(systemName: "waveform").font(.system(size: 56)).foregroundStyle(Theme.accentText).symbolEffect(.variableColor.iterative, isActive: !still).padding(.top, 24)
        .accessibilityHidden(true)
      Text(check.status.text).font(.title3.weight(.semibold)).multilineTextAlignment(.center)
        .onChange(of: check.status.text, initial: true) { AccessibilityNotification.Announcement(check.status.text).post() }
      if check.canSkip { Button(t("check.skip")) { model.act("checkSkip") }.buttonStyle(.main) }
      Button(t("tune.stop")) { model.act("checkHalt") }.buttonStyle(.second)
      turns(check.turns)
    }
  }

  @ViewBuilder private func turns(_ list: [String]) -> some View {
    if !list.isEmpty {
      VStack(alignment: .leading, spacing: 6) {
        ForEach(list, id: \.self) { Text($0).font(.subheadline).foregroundStyle(Theme.secondary) }
      }
      .card()
    }
  }

  private func outcome(_ result: CheckView.Result) -> some View {
    VStack(alignment: .leading, spacing: 10) {
      ForEach(result.notes, id: \.self) { Text($0).font(.subheadline).foregroundStyle(Theme.secondary) }
      ForEach(result.lines, id: \.self) { Text($0) }
      if !result.first.isEmpty { Text(result.first).font(.headline) }
      if !result.rows.isEmpty {
        DisclosureGroup(t("app.details")) {
          ForEach(result.rows, id: \.name) { row in
            HStack(alignment: .firstTextBaseline) {
              Text(row.name)
              Spacer()
              VStack(alignment: .trailing) {
                Text(row.diff).font(.value(15, .subheadline)).foregroundStyle(row.clear ? Theme.accentText : Theme.text)
                Text("\(row.ref) / \(row.now)").font(.caption).foregroundStyle(Theme.secondary)
              }
            }
            .padding(.vertical, 4)
            .accessibilityElement(children: .combine)
          }
        }
      }
      Button(t("match.remember"), action: save).buttonStyle(.main)
    }
    .card()
  }

  private func tools(_ check: CheckView) -> some View {
    VStack(alignment: .leading, spacing: 10) {
      let measure = Button(t("app.measure")) { model.act("checkMeasure") }
      if check.reference || check.result != nil { measure.buttonStyle(.second) } else { measure.buttonStyle(.main) }
      Text(t("app.measureHelp")).font(.footnote).foregroundStyle(Theme.secondary)
      if check.reference, !check.byType, model.device?.link != "none" {
        Button(t("tune.btn")) { model.act("checkTune") }.buttonStyle(.second).disabled(!check.canTune)
        if !check.canTune { Text(t("tune.noLive")).font(.footnote).foregroundStyle(Theme.secondary) }
      }
      turns(check.turns)
      Button(t("app.fromFile")) { choosing = true }.buttonStyle(.second)
      if !check.refs.isEmpty {
        DisclosureGroup(t("ref.listTitle", ["artist": model.tone?.artist ?? ""])) {
          ForEach(check.refs) { ref in
            HStack {
              Text(ref.name).font(.subheadline).foregroundStyle(Theme.secondary)
              Spacer()
              Button(t("lib.delete"), systemImage: "trash", role: .destructive) { model.act("removeRef", ["id": ref.id]) }
                .labelStyle(.iconOnly).buttonStyle(.small()).accessibilityLabel(t("ref.removeLabel", ["ref": ref.name]))
            }
          }
        }
      }
      Text(t("match.privacy")).font(.footnote).foregroundStyle(Theme.secondary)
      if !check.input.isEmpty { Label(check.input, systemImage: "mic").font(.footnote).foregroundStyle(Theme.secondary) }
    }
  }

  private func failure(_ fail: CheckView.Failure) -> some View {
    VStack(alignment: .leading, spacing: 12) {
      Image(systemName: "mic.slash").font(.system(size: 40)).foregroundStyle(Theme.failed).accessibilityHidden(true)
      Text(fail.title).font(.title(22, .title3)).accessibilityAddTraits(.isHeader)
      Text(fail.text).foregroundStyle(Theme.secondary)
      ForEach(Array(fail.steps.enumerated()), id: \.offset) { n, step in Text("\(n + 1). \(step)") }
      if fail.settings {
        Button(t("fail.mic.settings")) {
          if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
        }
        .buttonStyle(.main)
        Button(t("fail.retry")) { model.act("checkRetry") }.buttonStyle(.second)
      } else {
        Button(t("fail.retry")) { model.act("checkRetry") }.buttonStyle(.main)
      }
      Button(t("fail.mic.skip")) { dismiss() }.buttonStyle(.second)
      if !fail.detail.isEmpty { DisclosureGroup(t("fail.details")) { Text(fail.detail).font(.footnote).textSelection(.enabled) } }
    }
    .card(16)
  }
}

/// The ring of 60 ticks that fills to the score, and a bar per band: the line in the middle is the tone that was kept.
private struct Meter: View {
  @Environment(\.accessibilityReduceMotion) private var still
  @Environment(\.dynamicTypeSize) private var textSize
  let meter: CheckView.Meter

  private var color: Color {
    switch meter.state {
    case "matched": Theme.verified
    case "far": Theme.failed
    default: Theme.accent
    }
  }
  private var symbol: String? { ["matched": "checkmark", "close": "water.waves", "far": "xmark"][meter.state] }

  var body: some View {
    VStack(spacing: 14) {
      ZStack {
        ForEach(0..<60, id: \.self) { n in
          Capsule().fill(n < (meter.percent ?? 0) * 60 / 100 ? color : Theme.line)
            .frame(width: 4, height: 16).offset(y: -94).rotationEffect(.degrees(Double(n) * 6))
        }
        VStack(spacing: 0) {
          Text(meter.percent.map { "\($0)%" } ?? "–").font(.value(44, .largeTitle)).minimumScaleFactor(0.5).lineLimit(1)
          Text(t("match.goal")).font(.caption).foregroundStyle(Theme.secondary).lineLimit(1).minimumScaleFactor(0.5)
        }
        .frame(width: 124)
      }
      .frame(width: 204, height: 204)
      .animation(still ? nil : .easeOut(duration: 0.15), value: meter.percent)
      Label { Text(meter.word) } icon: { if let symbol { Image(systemName: symbol).foregroundStyle(color) } }
        .font(.title(26, .title2))
      Text(meter.detail).multilineTextAlignment(.center).foregroundStyle(Theme.secondary).frame(minHeight: 44, alignment: .top)
      if textSize.isAccessibilitySize { bandRows } else { bandBars }
      VStack(alignment: .leading, spacing: 4) {
        if !textSize.isAccessibilitySize { Text(meter.legend) } // the rows have no line and no bar
        Text(meter.vs)
      }
      .font(.footnote).foregroundStyle(Theme.secondary).frame(maxWidth: .infinity, alignment: .leading)
    }
  }

  private var bandBars: some View {
    HStack(alignment: .top, spacing: 6) {
      ForEach(meter.bands, id: \.name) { band in
        VStack(spacing: 4) {
          ZStack {
            RoundedRectangle(cornerRadius: 6).fill(Theme.raised)
            Capsule().fill(band.off ? Theme.failed : Theme.verified)
              .frame(width: 14, height: max(3, abs(band.fill) * 30)).offset(y: -band.fill * 15)
            Rectangle().fill(Theme.text).frame(height: 1)
          }
          .frame(height: 66)
          .accessibilityHidden(true)
          Text(band.name).font(.caption2).lineLimit(1).minimumScaleFactor(0.6)
          Text(band.value).font(.value(12, .caption)).lineLimit(1).minimumScaleFactor(0.6)
          Text(band.note.isEmpty ? " " : band.note).font(.caption2).foregroundStyle(Theme.secondary).lineLimit(2).minimumScaleFactor(0.7).multilineTextAlignment(.center)
        }
        .frame(maxWidth: .infinity)
        .accessibilityElement(children: .combine)
      }
    }
  }

  /// Large text: five columns leave no room for the names, so the bars make way for rows.
  private var bandRows: some View {
    VStack(spacing: 10) {
      ForEach(meter.bands, id: \.name) { band in
        VStack(alignment: .leading, spacing: 2) {
          HStack(alignment: .firstTextBaseline) {
            Text(band.name)
            Spacer(minLength: 8)
            Text(band.value).font(.value(17, .body)).foregroundStyle(band.off ? Theme.failed : Theme.text)
          }
          .lineLimit(1).minimumScaleFactor(0.6)
          if !band.note.isEmpty { Text(band.note).font(.footnote).foregroundStyle(Theme.secondary) }
        }
        .accessibilityElement(children: .combine)
      }
    }
  }
}
