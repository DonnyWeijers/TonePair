// The native connection screen (#29, App Review guideline 4.2): a status bar above the page and a sheet with the
// device choice, the connection status, the steps, connect, help, the rig and the demo. The page reports its state (PageConnection, through
// tmApp "connection") and does every action itself (window.ToneMatchNative), so the device code and its safety
// checks stay in one place: src/ui/native.ts.

import Combine
import SwiftUI

final class ConnectionModel: ObservableObject {
  /// nil until the page has reported. A reload (the demo, a stopped web process) keeps the last state until the page
  /// reports again, so an open connection screen stays open.
  @Published var state: PageConnection?
  /// The connection screen is open. The page can ask for it too (its Connect button).
  @Published var open = false
  /// Runs a script in the page; set by PageBridge.
  var run: ((String) -> Void)?

  func perform(_ action: [String: Any]) {
    if let js = connectionScript(action) { run?(js) }
  }
}

private func lamp(_ kind: PageConnection.Kind) -> Color {
  switch kind {
  case .ok: return .green
  case .err: return .red
  case .neutral: return Color(.systemGray)
  }
}

private func name(_ s: PageConnection) -> String {
  s.devices.first { $0.id == s.device }?.name ?? s.device
}

/// One line above the page: the device and its status. Opens the connection screen.
struct ConnectionBar: View {
  @ObservedObject var model: ConnectionModel

  var body: some View {
    if let s = model.state {
      Button {
        model.open = true
      } label: {
        HStack(spacing: 10) {
          Circle().fill(lamp(s.kind)).frame(width: 10, height: 10)
          VStack(alignment: .leading, spacing: 1) {
            HStack(spacing: 6) {
              Text(name(s)).font(.subheadline.weight(.semibold))
              if s.demoOn {
                Text("Demo").font(.caption2.weight(.semibold)).foregroundStyle(Color.accentColor)
              }
            }
            Text(s.line).font(.caption).foregroundStyle(.secondary).lineLimit(1)
          }
          Spacer(minLength: 8)
          Image(systemName: "chevron.down.circle").foregroundStyle(.secondary)
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 8)
        .contentShape(Rectangle())
      }
      .buttonStyle(.plain)
      .background(.bar)
      .accessibilityElement(children: .ignore)
      .accessibilityLabel("Connection: \(name(s)). \(s.line)")
      .accessibilityHint("Opens device, status and demo.")
      .accessibilityAddTraits(.isButton)
      .sheet(isPresented: $model.open) { ConnectionView(model: model) }
    }
  }
}

struct ConnectionView: View {
  @ObservedObject var model: ConnectionModel
  @Environment(\.dismiss) private var dismiss

  var body: some View {
    NavigationStack {
      Form {
        if let s = model.state {
          Section("Device") {
            Picker(
              "Device",
              selection: Binding(get: { s.device }, set: { model.perform(["op": "device", "id": $0]) })
            ) {
              ForEach(s.devices) { Text($0.name).tag($0.id) }
            }
            .pickerStyle(.inline)
            .labelsHidden()
            .disabled(s.busy)
          }
          Section("Status") {
            HStack(alignment: .firstTextBaseline, spacing: 10) {
              Circle().fill(lamp(s.kind)).frame(width: 10, height: 10).accessibilityHidden(true)
              if s.settled { Text("Connected") } else { Text(s.status).textSelection(.enabled) }
            }
            if s.showsSteps {
              ForEach(Array(s.steps.enumerated()), id: \.offset) { i, step in
                StepRow(number: i + 1, step: step, done: i < s.stepNow, now: i == s.stepNow)
              }
            }
            if s.targets.isEmpty && !s.target.isEmpty {
              LabeledContent("Target", value: s.target)
            }
            if let label = s.connect {
              Button(label) { model.perform(["op": "connect"]) }
            }
            if s.showsHelp {
              DisclosureGroup("Don't see your device?") {
                ForEach(s.help, id: \.self) { Text($0).font(.subheadline).foregroundStyle(.secondary) }
              }
            }
          }
          if !s.targets.isEmpty || s.more {
            Section {
              if !s.targets.isEmpty { rigPicker(s) }
              if s.more {
                Button {
                  dismiss()
                  model.perform(["op": "more"])
                } label: {
                  VStack(alignment: .leading, spacing: 2) {
                    Text("More settings")
                    Group {
                      if s.device == "midi" { Text("Which knob is which number") } else if s.targets.isEmpty { Text("Advanced") } else { Text("Scan rigs, Diagnose and Advanced") }
                    }
                    .font(.caption).foregroundStyle(.secondary)
                  }
                }
              }
            }
          }
          if s.showsDemo {
            Section {
              Toggle(
                "Demo: a simulated Stage",
                isOn: Binding(get: { s.demoOn }, set: { model.perform(["op": "demo", "on": $0]) })
              )
              .disabled(!s.demoAvailable)
            } footer: {
              Text(
                "Connecting, scanning rigs, sending and reading back work, but nothing goes to a real device. The page reloads when you switch the demo on or off."
              )
            }
          }
        } else {
          ProgressView()
        }
      }
      .navigationTitle("Connection")
      .navigationBarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } }
      }
    }
    .presentationDetents([.medium, .large])
  }
  /// A list of its own: a scanned Stage can have hundreds of rigs.
  private func rigPicker(_ s: PageConnection) -> some View {
    Picker(
      "Rig to edit",
      selection: Binding(
        get: { s.targetId },
        set: { if !$0.isEmpty { model.perform(["op": "target", "id": $0]) } })
    ) {
      if s.targetId.isEmpty { Text("Choose a rig").tag("") }
      ForEach(s.targets) { Text($0.label).tag($0.id) }
    }
    .pickerStyle(.navigationLink)
    .disabled(s.busy)
  }
}

/// One numbered step to connect: done, asked for now, or still to come.
private struct StepRow: View {
  let number: Int
  let step: PageConnection.Step
  let done: Bool
  let now: Bool

  var body: some View {
    HStack(alignment: .firstTextBaseline, spacing: 10) {
      Image(systemName: done ? "checkmark.circle.fill" : "\(number).circle")
        .foregroundStyle(done ? Color.green : now ? Color.accentColor : Color.secondary)
        .accessibilityHidden(true)
      VStack(alignment: .leading, spacing: 2) {
        Text(step.title).font(.subheadline.weight(now ? .semibold : .regular))
        if !step.body.isEmpty { Text(step.body).font(.caption).foregroundStyle(.secondary) }
      }
    }
    .accessibilityElement(children: .combine)
    .accessibilityValue(done ? Text("Done") : Text(verbatim: ""))
  }
}
