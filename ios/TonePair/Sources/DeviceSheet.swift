// The device: which one, connecting it, and the rig, tone or numbers it gets. What each state shows comes from the script.

import SwiftUI
import TonePairCore

struct DeviceSheet: View {
  @Environment(AppModel.self) private var model

  var body: some View {
    List {
      if let device = model.device {
        Section {
          Picker(t("conn.device"), selection: Binding { device.id } set: { model.act("device", ["id": $0]) }) {
            ForEach(model.devices) { Text($0.name.sentence).tag($0.id) }
          }
          .disabled(device.busy || device.kemper?.scanning == true)
        } footer: {
          Text(device.blurb).foregroundStyle(Theme.secondary)
        }
        .listRowBackground(Theme.panel)
        if !device.cannot.isEmpty { Section { Text(device.cannot).foregroundStyle(Theme.secondary) }.listRowBackground(Theme.panel) }
        if !device.connect.isEmpty { Connection(device: device) }
        if device.link == "target" || device.link == "ready", !device.targets.isEmpty { Targets(device: device) }
        if let kemper = device.kemper { KemperParts(device: device, kemper: kemper) }
        if let fx100 = device.fx100 { FX100Parts(device: device, fx100: fx100) }
        if let midi = device.midi { MidiParts(midi: midi) }
        if let amps = device.amps { AmpParts(amps: amps) }
        if device.file { Section { Text(t("conn.fileNote")).foregroundStyle(Theme.secondary) }.listRowBackground(Theme.panel) }
        ProblemLink()
      }
    }
    .themedList()
    .navigationTitle(t("conn.title"))
    .navigationBarTitleDisplayMode(.inline)
    .toolbar { DoneButton() }
  }
}

private struct Connection: View {
  @Environment(AppModel.self) private var model
  let device: DeviceView
  private var linked: Bool { device.link == "ready" || device.link == "target" }

  var body: some View {
    Section {
      if device.busy && !linked {
        VStack(spacing: 12) {
          ProgressView().controlSize(.large)
          Text(device.status.text).font(.headline).multilineTextAlignment(.center)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 24)
      } else {
        Label {
          VStack(alignment: .leading, spacing: 2) {
            Text(device.state).font(.headline)
            Text(device.status.text.after(device.state)).font(.subheadline).foregroundStyle(device.status.kind == "err" ? Theme.failed : Theme.secondary)
          }
        } icon: {
          Image(systemName: device.status.kind == "err" ? "exclamationmark.triangle" : linked ? "checkmark" : "cable.connector")
            .foregroundStyle(device.status.kind == "err" ? Theme.failed : linked ? Theme.verified : Theme.secondary)
            .accessibilityHidden(true)
        }
        .accessibilityElement(children: .combine)
      }
    }
    .listRowBackground(Theme.panel)

    if !linked && !device.busy {
      Section {
        ForEach(Array(device.steps.enumerated()), id: \.offset) { n, step in
          HStack(alignment: .top, spacing: 12) {
            Text("\(n + 1)").font(.footnote.weight(.bold)).frame(width: 26, height: 26)
              .foregroundStyle(step.state == "now" ? Theme.onAccent : Theme.secondary)
              .background(step.state == "now" ? Theme.accent : Theme.raised, in: .circle)
            VStack(alignment: .leading, spacing: 2) {
              Text(step.title).font(.body.weight(.semibold))
              Text(step.body).font(.subheadline).foregroundStyle(Theme.secondary)
            }
          }
          .accessibilityElement(children: .combine)
        }
        .listRowSeparator(.hidden)
      }
      .listRowBackground(Color.clear)
      Section {
        VStack(spacing: 8) {
          Button(device.connect) { model.act("connect") }.buttonStyle(.main)
          if device.canDemo && !device.demo { Button(t("app.demo")) { model.act("demo", ["on": true]) }.buttonStyle(.second) }
        }
        .listRowInsets(EdgeInsets())
        if !device.help.isEmpty {
          DisclosureGroup(t("conn.help")) {
            ForEach(device.help, id: \.self) { Text($0).font(.subheadline).foregroundStyle(Theme.secondary) }
          }
        }
      }
      .listRowBackground(Color.clear)
      .listRowSeparator(.hidden)
    }
    if device.demo {
      Section {
        Toggle(t("demo.label"), isOn: Binding { device.demo } set: { model.act("demo", ["on": $0]) }).tint(Theme.verified).disabled(device.busy)
      } footer: {
        Text(t("demo.note")).foregroundStyle(Theme.secondary)
      }
      .listRowBackground(Theme.panel)
    }
  }
}

private struct Targets: View {
  @Environment(AppModel.self) private var model
  let device: DeviceView
  var body: some View {
    Section {
      ForEach(device.targets) { target in
        Button {
          model.act("target", ["id": target.id])
        } label: {
          HStack {
            Text(target.label).foregroundStyle(Theme.text)
            Spacer()
            if target.id == device.target { Image(systemName: "checkmark").foregroundStyle(Theme.accentText).accessibilityHidden(true) }
          }
          .contentShape(.rect)
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(target.id == device.target ? .isSelected : [])
      }
      .disabled(device.busy)
    } header: {
      Text(t(device.kemper == nil ? "conn.device" : "rig.edit"))
    } footer: {
      if device.kemper != nil { Text(t("app.onlyThisRig")).foregroundStyle(Theme.secondary) }
    }
    .listRowBackground(Theme.panel)
  }
}

private struct KemperParts: View {
  @Environment(AppModel.self) private var model
  let device: DeviceView
  let kemper: DeviceView.Kemper
  @State private var from = 1
  @State private var to = 5

  var body: some View {
    if device.link == "ready" || device.link == "target" {
      Section {
        if kemper.scanning {
          HStack(spacing: 12) {
            ProgressView()
            Text(kemper.scan.text).font(.subheadline)
            Spacer()
            Button(t("app.stop")) { model.act("stopScan") }
          }
        } else {
          Stepper("\(t("rig.from")) \(from)", value: $from, in: 1...125)
          Stepper("\(t("rig.to")) \(to)", value: $to, in: 1...125)
          Button(t("rig.scan")) { model.act("scan", ["from": from, "to": max(from, to)]) }.disabled(device.busy)
          StatusLine(status: kemper.scan)
        }
      } header: {
        Text(kemper.count)
      } footer: {
        Text(t("rig.scanNote")).foregroundStyle(Theme.secondary)
      }
      .listRowBackground(Theme.panel)
      Section {
        Toggle(t("rig.auto"), isOn: Binding { kemper.autoRig } set: { model.act("kemper", ["what": "autoRig", "value": $0 ? "true" : "false"]) }).tint(Theme.verified)
        Button(t("rig.match")) { model.act("matchRig") }
        Button(t("rig.load")) { model.act("loadRig") }.disabled(device.target.isEmpty)
      }
      .disabled(device.busy)
      .listRowBackground(Theme.panel)
    }
    Section {
      NavigationLink(t("app.advanced")) { KemperAdvanced() }
    }
    .listRowBackground(Theme.panel)
  }
}

private struct KemperAdvanced: View {
  @Environment(AppModel.self) private var model

  var body: some View {
    List {
      if let device = model.device, let kemper = device.kemper {
        Section {
          port(t("conn.out"), "output", kemper.output, kemper.outputs)
          port(t("conn.in"), "input", kemper.input, kemper.inputs)
          Picker(t("conn.channel"), selection: set("channel", String(kemper.channel))) { ForEach(1...16, id: \.self) { Text("\($0)").tag(String($0)) } }
          Picker(t("conn.protocol"), selection: set("proto", kemper.proto)) {
            Text("NRPN").tag("nrpn")
            Text("SysEx").tag("sysex")
          }
        }
        .disabled(device.busy)
        .listRowBackground(Theme.panel)
        Section(t("conn.diagTitle")) {
          Button(t("conn.diag")) { model.act("diagnose") }.disabled(device.busy)
          StatusLine(status: device.status)
          if !kemper.diagnosis.isEmpty { Text(kemper.diagnosis).font(.footnote).textSelection(.enabled) }
        }
        .listRowBackground(Theme.panel)
        if !kemper.monitor.isEmpty {
          Section(t("conn.monitor")) { Text(kemper.monitor).font(.caption.monospaced()).textSelection(.enabled) }.listRowBackground(Theme.panel)
        }
      }
    }
    .themedList()
    .navigationTitle(t("app.advanced"))
    .navigationBarTitleDisplayMode(.inline)
  }

  private func set(_ what: String, _ now: String) -> Binding<String> {
    Binding { now } set: { model.act("kemper", ["what": what, "value": $0]) }
  }
  private func port(_ title: String, _ what: String, _ now: String, _ list: [Named]) -> some View {
    Picker(title, selection: set(what, now)) {
      if !list.contains(where: { $0.id == now }) { Text(t("common.none")).tag(now) }
      ForEach(list) { Text($0.name).tag($0.id) }
    }
  }
}

private struct FX100Parts: View {
  @Environment(AppModel.self) private var model
  let device: DeviceView
  let fx100: DeviceView.FX100

  var body: some View {
    if fx100.ready {
      Section {
        Text(fx100.info).font(.subheadline)
        Button(t("conn.read")) { model.act("fxRead") }
        StatusLine(status: fx100.read)
        Button(device.connect, role: .destructive) { model.act("connect") }
      }
      .disabled(device.busy)
      .listRowBackground(Theme.panel)
      Section {
        if fx100.canChangeAmp {
          Toggle(t("fx.changeAmp"), isOn: Binding { fx100.changeAmp } set: { model.act("fxAmp", ["on": $0]) }).tint(Theme.verified).disabled(device.busy)
        }
      } footer: {
        Text(fx100.amp).foregroundStyle(Theme.secondary)
      }
      .listRowBackground(Theme.panel)
    }
    if !fx100.log.isEmpty {
      Section { DisclosureGroup(t("conn.btLog")) { Text(fx100.log).font(.caption.monospaced()).textSelection(.enabled) } }.listRowBackground(Theme.panel)
    }
  }
}

private struct MidiParts: View {
  @Environment(AppModel.self) private var model
  let midi: DeviceView.Midi
  @State private var name = ""
  @State private var numbers: [String: String] = [:]
  @FocusState private var focus: String?

  var body: some View {
    Section {
      LabeledContent(t("cc.name")) {
        TextField(t("cc.name"), text: $name).multilineTextAlignment(.trailing).focused($focus, equals: "name").onSubmit { store("name") }
      }
      if !midi.outputs.isEmpty {
        Picker(t("cc.out"), selection: Binding { midi.output } set: { model.act("ccOutput", ["id": $0]) }) {
          if !midi.outputs.contains(where: { $0.id == midi.output }) { Text(t("cc.pickOut")).tag(midi.output) }
          ForEach(midi.outputs) { Text($0.name).tag($0.id) }
        }
      }
      Picker(t("cc.channel"), selection: Binding { midi.channel } set: { model.act("ccChannel", ["channel": $0]) }) {
        ForEach(1...16, id: \.self) { Text("\($0)").tag($0) }
      }
    } footer: {
      Text(t("cc.warn")).foregroundStyle(Theme.secondary)
    }
    .listRowBackground(Theme.panel)
    Section {
      ForEach(midi.knobs) { knob in
        HStack {
          Text(knob.label)
          Spacer()
          TextField(t("cc.byHand"), text: Binding { numbers[knob.key] ?? "" } set: { numbers[knob.key] = $0 })
            .keyboardType(.numberPad).multilineTextAlignment(.trailing).frame(width: 90).focused($focus, equals: knob.key)
            .accessibilityLabel(knob.label)
          Button(t("cc.test")) { model.act("ccTest", ["key": knob.key]) }.disabled(knob.number == nil).accessibilityLabel(t("cc.testKnob", ["knob": knob.label]))
        }
        .buttonStyle(.borderless)
      }
      StatusLine(status: midi.field)
    } header: {
      Text(t("cc.title"))
    } footer: {
      Text(t("cc.tableNote")).foregroundStyle(Theme.secondary)
    }
    .listRowBackground(Theme.panel)
    .onAppear(perform: load)
    .onDisappear { if let focus { store(focus) } }
    .onChange(of: focus) { old, _ in if let old { store(old) } }
  }

  private func load() {
    name = midi.name
    numbers = Dictionary(uniqueKeysWithValues: midi.knobs.map { ($0.key, $0.number.map(String.init) ?? "") })
  }
  private func store(_ field: String) {
    if field == "name" {
      if name != midi.name { model.act("ccName", ["name": name]) }
    } else if (numbers[field] ?? "") != (midi.knobs.first { $0.key == field }?.number.map(String.init) ?? "") {
      model.act("ccNumber", ["key": field, "number": numbers[field] ?? ""])
    }
  }
}

private struct AmpParts: View {
  @Environment(AppModel.self) private var model
  let amps: DeviceView.Amps

  var body: some View {
    Section {
      Picker(t("amp.title"), selection: Binding { amps.chosen } set: { model.act("amp", ["id": $0]) }) {
        Text(t("amp.generic")).tag("")
        ForEach(amps.mine) { Text($0.name).tag($0.id) }
      }
      ForEach(amps.mine) { amp in NavigationLink(amp.name) { AmpEditor(id: amp.id) } }
      Button(t("amp.add"), systemImage: "plus") { model.act("addAmp") }
    } header: {
      Text(t("amp.mineTitle"))
    } footer: {
      Text(t("amp.mineNote")).foregroundStyle(Theme.secondary)
    }
    .listRowBackground(Theme.panel)
  }
}

private struct AmpEditor: View {
  @Environment(AppModel.self) private var model
  @Environment(\.dismiss) private var dismiss
  let id: String
  @State private var name = ""
  @State private var sure = false

  var body: some View {
    List {
      if let amps = model.device?.amps, let amp = amps.mine.first(where: { $0.id == id }) {
        Section {
          TextField(t("amp.nameLabel"), text: $name).onSubmit { edit("name", name) }
          Picker(t("app.toneControls"), selection: Binding { amp.eq } set: { edit("eq", $0) }) { ForEach(amps.eqs) { Text($0.name).tag($0.id) } }
          Picker(t("app.scale"), selection: Binding { amp.scale } set: { edit("scale", $0) }) { ForEach(amps.scales) { Text($0.name).tag($0.id) } }
          Toggle(t("amp.master"), isOn: Binding { amp.master } set: { edit("master", $0) })
          Toggle(t("amp.reverb"), isOn: Binding { amp.reverb } set: { edit("reverb", $0) })
          Toggle(t("amp.delay"), isOn: Binding { amp.delay } set: { edit("delay", $0) })
        }
        .tint(Theme.verified)
        .listRowBackground(Theme.panel)
        Section { Button(t("amp.removeLabel", ["name": amp.name]), role: .destructive) { sure = true } }.listRowBackground(Theme.panel)
          .confirmationDialog(t("amp.removeConfirm", ["name": amp.name]), isPresented: $sure, titleVisibility: .visible) {
            Button(t("common.remove"), role: .destructive) {
              model.act("removeAmp", ["id": id])
              dismiss()
            }
          }
          .onAppear { name = amp.name }
      }
    }
    .themedList()
    .navigationTitle(name)
    .navigationBarTitleDisplayMode(.inline)
    .onDisappear { edit("name", name) }
  }

  private func edit(_ field: String, _ value: Any) {
    guard let amp = model.device?.amps?.mine.first(where: { $0.id == id }) else { return }
    if field == "name", value as? String == amp.name || (value as? String)?.isEmpty != false { return }
    model.act("editAmp", ["id": id, "to": [field: value]])
  }
}
