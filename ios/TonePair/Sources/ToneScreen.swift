// The tone of a song: what it is, the guitar, the core knobs, the signal chain, and the bar that sends it.

import SwiftUI
import TonePairCore

struct ToneScreen: View {
  @Environment(AppModel.self) private var model
  @Environment(\.dynamicTypeSize) private var size
  @State private var open: String?
  @State private var why = false
  @State private var typing: ToneView.Knob?
  @State private var typed = ""
  @State private var wide = false

  var body: some View {
    ScrollView {
      if let tone = model.tone {
        VStack(alignment: .leading, spacing: 12) {
          if wide && !size.isAccessibilitySize {
            HStack(alignment: .top, spacing: 24) {
              Header(tone: tone, why: $why)
              VStack(spacing: 12) {
                choices(tone)
                GuitarCard(tone: tone)
              }.frame(width: 340)
            }
          } else {
            Header(tone: tone, why: $why)
            choices(tone)
            GuitarCard(tone: tone)
          }
          if !tone.partTip.isEmpty { Text(tone.partTip).font(.footnote).foregroundStyle(Theme.secondary) }
          core(tone)
          Chain(blocks: tone.blocks, open: $open)
          if let block = tone.blocks.first(where: { $0.id == open }) {
            BlockPanel(block: block, turn: turn, type: type)
          }
          if tone.canLive { LiveCard(tone: tone) }
          if !tone.effects.isEmpty { EffectsCard(effects: tone.effects) }
          Button(t("match.btn"), systemImage: "waveform") { model.sheet = .match }.buttonStyle(.second)
          Text(tone.note).font(.footnote).foregroundStyle(Theme.secondary)
          source(tone.tags)
        }
        .disabled(model.locked)
        .opacity(model.locked ? 0.45 : 1)
        .padding(16)
        .frame(maxWidth: 1100)
        .frame(maxWidth: .infinity)
        .background(alignment: .top) { Tint(address: tone.artwork) }
      }
    }
    .onGeometryChange(for: Bool.self) { $0.size.width > 700 } action: { wide = $0 }
    .background(Theme.background)
    .navigationBarTitleDisplayMode(.inline)
    .toolbar(.hidden, for: .tabBar)
    .toolbarBackground(.hidden, for: .navigationBar)
    .deviceButton()
    .safeAreaInset(edge: .bottom, spacing: 0) { SendBar() }
    .alert(typing?.label ?? "", isPresented: Binding { typing != nil } set: { if !$0 { typing = nil } }) {
      TextField(typing?.text ?? "", text: $typed).keyboardType(.decimalPad)
      Button(t("app.set")) {
        if let typing, model.now(Bool.self, "typed", ["key": typing.key, "text": typed]) == false { invalid = true }
      }
      Button(t("app.cancel"), role: .cancel) {}
    }
    .alert(t("knob.invalid"), isPresented: $invalid) { Button("OK") {} }
  }
  @State private var invalid = false

  /// Where the genre tags come from, as the terms of MusicBrainz ask.
  @ViewBuilder private func source(_ tags: String?) -> some View {
    if tags != "" {
      let credit = "\(t("src.tags")) [MusicBrainz](https://musicbrainz.org/) (CC BY-NC-SA 3.0)"
      Text(tags == nil ? AttributedString(t("src.noTags")) : (try? AttributedString(markdown: credit)) ?? AttributedString(credit))
        .font(.footnote).foregroundStyle(Theme.secondary)
    }
  }

  private func turn(_ knob: ToneView.Knob, _ value: Double) { model.act("knob", ["key": knob.key, "value": value]) }
  private func type(_ knob: ToneView.Knob) {
    typed = ""
    typing = knob
  }

  @ViewBuilder private func choices(_ tone: ToneView) -> some View {
    let layout = size.isAccessibilitySize ? AnyLayout(VStackLayout(spacing: 8)) : AnyLayout(HStackLayout(spacing: 8))
    layout {
      Picker(t("part.title"), selection: Binding { tone.part } set: { model.act("part", ["part": $0]) }) {
        Text(t("part.rhythm")).tag("rhythm")
        Text(t("part.lead")).tag("lead")
      }
      .pickerStyle(.segmented)
      HStack(spacing: 0) {
        step("chevron.left", t("app.previousType"), tone.previous, -1)
        Menu {
          Picker(t("ctl.type"), selection: Binding { tone.type.id } set: { model.act("type", ["id": $0]) }) {
            ForEach(tone.types) { Text($0.name).tag($0.id) }
          }
        } label: {
          HStack(spacing: 4) {
            Text(tone.type.name).font(.subheadline.weight(.semibold)).lineLimit(1).minimumScaleFactor(0.7)
            Image(systemName: "chevron.down").font(.caption2)
          }
          .foregroundStyle(Theme.text)
          .frame(maxWidth: .infinity, minHeight: 44)
        }
        .accessibilityLabel(t("ctl.type"))
        .accessibilityValue(tone.type.name)
        step("chevron.right", t("app.nextType"), tone.next, 1)
      }
      .background(Theme.raised, in: .rect(cornerRadius: 10))
    }
  }
  private func step(_ symbol: String, _ label: String, _ on: Bool, _ by: Int) -> some View {
    Button { model.act("step", ["by": by]) } label: { Image(systemName: symbol).font(.footnote.weight(.semibold)).frame(width: 44, height: 44) }
      .disabled(!on)
      .accessibilityLabel(label)
  }

  @ViewBuilder private func core(_ tone: ToneView) -> some View {
    if size.isAccessibilitySize {
      VStack(spacing: 0) {
        ForEach(tone.core) { knob in
          if knob != tone.core.first { Divider() }
          KnobRow(knob: knob, turn: { turn(knob, $0) }, type: { type(knob) })
        }
      }.card()
    } else {
      HStack(alignment: .top, spacing: 4) {
        ForEach(tone.core) { knob in
          Dial(
            knob: knob, size: wide ? 72 : 52, turn: { turn(knob, $0) }, reset: { model.act("resetKnob", ["key": knob.key]) }, type: { type(knob) })
        }
      }.card()
    }
  }
}

/// The colour of the cover behind the header. Decoration.
private struct Tint: View {
  @Environment(AppModel.self) private var model
  let address: String
  var body: some View {
    LinearGradient(colors: [(model.covers.cover(address)?.tint ?? Theme.accent).opacity(0.28), .clear], startPoint: .top, endPoint: .bottom)
      .frame(height: 420)
      .offset(y: -160)
      .accessibilityHidden(true)
      .allowsHitTesting(false)
  }
}

private struct Header: View {
  @Environment(\.accessibilityReduceMotion) private var still
  @Environment(AppModel.self) private var model
  @Environment(\.dynamicTypeSize) private var size
  let tone: ToneView
  @Binding var why: Bool

  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      HStack(alignment: .top, spacing: 14) {
        if !size.isAccessibilitySize { CoverImage(address: tone.artwork, size: 84) }
        VStack(alignment: .leading, spacing: 2) {
          Text(tone.eyebrow).font(.caption.weight(.semibold)).textCase(.uppercase).foregroundStyle(Theme.accentText)
          Text(tone.title).font(.title(24, .title2)).lineLimit(3).minimumScaleFactor(0.8).accessibilityAddTraits(.isHeader)
          if !tone.artist.isEmpty { Text(tone.artist).font(.subheadline).foregroundStyle(Theme.secondary) }
          Text(tone.type.name).font(.subheadline.weight(.semibold)).foregroundStyle(Theme.accentText)
        }
      }
      HStack {
        MusicBadge(page: tone.page)
        Spacer()
        Button(tone.toggle.isEmpty ? t("app.why") : tone.toggle) {
          if tone.toggle.isEmpty { withAnimation(still ? nil : .default) { why.toggle() } } else { model.act("toggleSaved") }
        }
        .font(.subheadline).buttonStyle(.small(.trailing))
      }
      if why || !tone.toggle.isEmpty || tone.mine {
        VStack(alignment: .leading, spacing: 6) {
          ForEach([tone.description, tone.recording].filter { !$0.isEmpty }, id: \.self) { Text($0) }
        }
        .font(.subheadline).foregroundStyle(Theme.secondary)
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }
}

private struct GuitarCard: View {
  @Environment(AppModel.self) private var model
  @Environment(\.dynamicTypeSize) private var textSize
  let tone: ToneView
  var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      // large text: the button goes under the name, which then has the whole width
      let row = textSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 4)) : AnyLayout(HStackLayout())
      row {
        Label(tone.guitar.name, systemImage: "guitars").font(.body.weight(.semibold)).lineLimit(2)
        if !textSize.isAccessibilitySize { Spacer() }
        Button(t("app.change")) { model.sheet = .guitar }.font(.subheadline).buttonStyle(.small(.trailing))
          .accessibilityLabel("\(t("app.change")): \(t("ctl.guitar"))")
      }
      if !tone.guitar.note.isEmpty {
        (Text(t("app.onGuitar") + " ").foregroundStyle(Theme.accentText).bold() + Text(tone.guitar.note).foregroundStyle(Theme.secondary)).font(.subheadline)
      }
    }.card()
  }
}

/// The blocks of the tone in the order you hear them.
private struct Chain: View {
  let blocks: [ToneView.Block]
  @Binding var open: String?
  @Environment(\.accessibilityReduceMotion) private var still

  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      HStack(alignment: .firstTextBaseline, spacing: 8) {
        Text(t("chain.label")).font(.title(17, .headline)).accessibilityAddTraits(.isHeader)
        Text(t("app.tapBlock")).font(.footnote).foregroundStyle(Theme.secondary)
      }
      ScrollView(.horizontal, showsIndicators: false) {
        HStack(spacing: 6) {
          ForEach(blocks) { block in
            Button {
              withAnimation(still ? nil : .default) { open = open == block.id ? nil : block.id }
            } label: {
              VStack(spacing: 4) {
                Image(systemName: block.on ? "circle.fill" : "circle").font(.system(size: 9)).foregroundStyle(block.on ? Theme.accent : Theme.secondary)
                Text(block.name).font(.footnote.weight(.semibold)).foregroundStyle(block.on ? Theme.text : Theme.secondary)
                if !block.on { Text(t("common.off")).font(.caption2).foregroundStyle(Theme.secondary) }
              }
              .frame(minWidth: 62, minHeight: 58)
              .padding(.horizontal, 4)
              .background(open == block.id ? Theme.accent.opacity(0.16) : Theme.panel, in: .rect(cornerRadius: 12))
              .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(open == block.id ? Theme.accent : Theme.line, lineWidth: open == block.id ? 2 : 1))
            }
            .buttonStyle(.plain)
            .accessibilityLabel(t(block.on ? "chain.on" : "chain.off", ["name": block.title]))
            .accessibilityAddTraits(open == block.id ? .isSelected : [])
          }
        }
      }
      .scrollClipDisabled()
    }
  }
}

private struct BlockPanel: View {
  @Environment(AppModel.self) private var model
  let block: ToneView.Block
  let turn: (ToneView.Knob, Double) -> Void
  let type: (ToneView.Knob) -> Void

  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      if block.fx {
        Toggle(isOn: Binding { block.on } set: { model.act("block", ["id": block.id, "on": $0]) }) { Text(block.title).font(.headline) }
          .tint(Theme.verified)
      } else {
        Text(block.title).font(.headline)
      }
      if !block.types.isEmpty {
        LabeledContent(t("knob.type").capitalizedFirst) {
          Picker(t("knob.typeLabel", ["group": block.title]), selection: Binding { block.type } set: { model.act("effect", ["id": block.id, "type": $0]) }) {
            ForEach(block.types) { Text($0.name).tag($0.id) }
          }.labelsHidden()
        }
      }
      if !block.slots.isEmpty {
        LabeledContent(t("knob.slot").capitalizedFirst) {
          Picker(t("knob.slotLabel", ["group": block.title]), selection: Binding { block.slot } set: { model.act("slot", ["id": block.id, "slot": $0]) }) {
            ForEach(block.slots, id: \.self) { Text($0).tag($0) }
          }.labelsHidden()
        }
      }
      ForEach(block.knobs) { knob in KnobSlider(knob: knob, turn: { turn(knob, $0) }, type: { type(knob) }) }
      if block.knobs.isEmpty { Text(t("chain.inCore")).font(.footnote).foregroundStyle(Theme.secondary) }
      if !block.tip.isEmpty { Text(block.tip).font(.footnote).foregroundStyle(Theme.secondary) }
    }.card()
  }
}

extension String {
  var capitalizedFirst: String { prefix(1).uppercased() + dropFirst() }
}

private struct LiveCard: View {
  @Environment(AppModel.self) private var model
  let tone: ToneView
  var body: some View {
    Toggle(isOn: Binding { tone.live } set: { model.act("live", ["on": $0]) }) {
      VStack(alignment: .leading, spacing: 2) {
        Text(t("ctl.live")).font(.body.weight(.semibold))
        Text(t("app.liveText")).font(.footnote).foregroundStyle(Theme.secondary)
      }
    }
    .tint(Theme.verified)
    .card()
  }
}

/// For an amp without effects of its own: the pedals to use, in order.
private struct EffectsCard: View {
  let effects: [ToneView.Effect]
  var body: some View {
    VStack(alignment: .leading, spacing: 12) {
      Text(t("chain.title")).font(.headline)
      ForEach(effects) { effect in
        VStack(alignment: .leading, spacing: 2) {
          Text(effect.name).font(.subheadline.weight(.semibold))
          Text(effect.where).font(.footnote).foregroundStyle(Theme.accentText)
          Text(effect.role).font(.footnote).foregroundStyle(Theme.secondary)
          Text(effect.values).font(.footnote)
        }
      }
    }.card()
  }
}

// MARK: the bar

/// The main button, what is known about the last send, and Save.
struct SendBar: View {
  @Environment(AppModel.self) private var model
  @Environment(\.dynamicTypeSize) private var size

  var body: some View {
    if let bar = model.bar, let tone = model.tone {
      VStack(spacing: 8) {
        if let chip = bar.chip {
          Button { model.sheet = .report } label: {
            HStack(spacing: 6) {
              Image(systemName: chip.ok ? "checkmark" : "exclamationmark.triangle").foregroundStyle(chip.ok ? Theme.verified : Theme.failed).accessibilityHidden(true)
              Text(chip.text).foregroundStyle(Theme.text)
              Text("· " + t("app.show")).foregroundStyle(Theme.secondary)
            }
            .font(.subheadline.weight(.medium))
            .frame(maxWidth: .infinity, minHeight: 44)
            .background(Theme.panel, in: .rect(cornerRadius: Theme.radius))
            .overlay(RoundedRectangle(cornerRadius: Theme.radius).strokeBorder(Theme.line))
          }
          .buttonStyle(.plain)
        } else if bar.op != "wait" {
          StatusLine(status: bar.lost.isEmpty ? bar.status : Status(text: [bar.status.text, bar.lost].filter { !$0.isEmpty }.joined(separator: " "), kind: "err"))
        }
        if bar.canUndo { Button(t("bar.undo")) { model.act("sendOld") }.buttonStyle(.second) }
        if bar.canKeep { Button(t("bar.keep")) { model.act("keepResult") }.buttonStyle(.second) }
        HStack(spacing: 8) {
          if bar.state != "none" { main(bar) }  // by hand: there is nothing to send
          if bar.op != "wait" { save(tone) }
        }
      }
      .frame(maxWidth: 1068)
      .padding(.horizontal, 16).padding(.top, 10).padding(.bottom, 8)
      .frame(maxWidth: .infinity)
      .background(.bar)
      .overlay(alignment: .top) { Divider() }
    }
  }

  private func main(_ bar: BarView) -> some View {
    Button { model.main() } label: {
      Text(bar.main).lineLimit(size.isAccessibilitySize ? 3 : 2).minimumScaleFactor(0.8)
    }
    .buttonStyle(.main)
    .disabled(bar.op == "wait")
    .keyboardShortcut(model.covered ? nil : KeyboardShortcut(.return))
    .overlay(alignment: .leading) {
      if let progress = bar.progress {
        GeometryReader { Rectangle().fill(Theme.accent.opacity(0.22)).frame(width: $0.size.width * progress) }
          .clipShape(.rect(cornerRadius: Theme.radius)).allowsHitTesting(false).accessibilityHidden(true)
      }
    }
  }

  private func save(_ tone: ToneView) -> some View {
    Button { model.sheet = .save } label: {
      VStack(spacing: 2) {
        Image(systemName: tone.saved ? "bookmark.fill" : "bookmark")
        Text(t(tone.saved ? "save.savedShort" : "save.go")).font(.caption.weight(.semibold)).lineLimit(1)
      }
      .foregroundStyle(tone.saved ? Theme.accentText : Theme.text)
      .padding(.horizontal, 8)
      .frame(minWidth: 64, minHeight: 52)
      .background(Theme.panel, in: .rect(cornerRadius: Theme.radius))
      .overlay(RoundedRectangle(cornerRadius: Theme.radius).strokeBorder(Theme.line))
    }
    .buttonStyle(.plain)
    .keyboardShortcut(model.covered ? nil : KeyboardShortcut("s"))
  }
}

/// What was sent and what came back, per setting.
struct CheckSheet: View {
  @Environment(AppModel.self) private var model

  var body: some View {
    List {
      if let report = model.bar?.report {
        Section { Text(report.summary) } footer: { Text(report.note).foregroundStyle(Theme.secondary) }
        Section(t("verify.title")) {
          ForEach(Array(report.rows.enumerated()), id: \.offset) { _, row in
            VStack(alignment: .leading, spacing: 2) {
              HStack {
                Text(row.label)
                Spacer()
                Image(systemName: row.state == "match" ? "checkmark" : row.state == "mismatch" ? "xmark" : row.state == "skipped" ? "minus" : "questionmark")
                  .foregroundStyle(row.state == "match" ? Theme.verified : row.state == "mismatch" ? Theme.failed : Theme.secondary)
                  .accessibilityHidden(true)  // the line below says it in words
              }
              Text("\(t("verify.thSent")) \(row.expected) · \(t("verify.thBack")) \(row.actual) · \(row.detail)").font(.footnote).foregroundStyle(Theme.secondary)
            }
            .accessibilityElement(children: .combine)
          }
        }
      }
      ProblemLink()
    }
    .themedList()
    .navigationTitle(t("verify.title"))
    .navigationBarTitleDisplayMode(.inline)
    .toolbar { DoneButton() }
  }
}
