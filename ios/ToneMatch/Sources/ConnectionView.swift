// The native connection screen (#29, App Review guideline 4.2): a status bar above the page and a sheet with the
// device choice, the connection status, connect and the demo. The page reports its state (PageConnection, through
// tmApp "connection") and does every action itself (window.ToneMatchNative), so the device code and its safety
// checks stay in one place: src/ui/native.ts.

import Combine
import SwiftUI

final class ConnectionModel: ObservableObject {
  /// nil until the page has reported. A reload (the demo, a stopped web process) keeps the last state until the page
  /// reports again, so an open connection screen stays open.
  @Published var state: PageConnection?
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
  @State private var open = false

  var body: some View {
    if let s = model.state {
      Button {
        open = true
      } label: {
        HStack(spacing: 10) {
          Circle().fill(lamp(s.kind)).frame(width: 10, height: 10)
          VStack(alignment: .leading, spacing: 1) {
            Text(name(s)).font(.subheadline.weight(.semibold))
            Text(s.target.isEmpty ? s.status : s.target).font(.caption).foregroundStyle(.secondary).lineLimit(1)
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
      .accessibilityLabel("Verbinding: \(name(s)). \(s.status)")
      .accessibilityHint("Opent apparaat, status en demo.")
      .accessibilityAddTraits(.isButton)
      .sheet(isPresented: $open) { ConnectionView(model: model) }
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
          Section("Apparaat") {
            Picker(
              "Apparaat",
              selection: Binding(get: { s.device }, set: { model.perform(["op": "device", "id": $0]) })
            ) {
              ForEach(s.devices) { Text($0.name).tag($0.id) }
            }
            .pickerStyle(.inline)
            .labelsHidden()
          }
          Section("Status") {
            HStack(alignment: .firstTextBaseline, spacing: 10) {
              Circle().fill(lamp(s.kind)).frame(width: 10, height: 10).accessibilityHidden(true)
              Text(s.status).textSelection(.enabled)
            }
            if !s.target.isEmpty {
              LabeledContent("Doel", value: s.target)
            }
            if let label = s.connect {
              Button(label) { model.perform(["op": "connect"]) }
            }
          }
          if s.device == "kemper" {
            Section {
              Toggle(
                "Demo: een gesimuleerde Stage",
                isOn: Binding(get: { s.demoOn }, set: { model.perform(["op": "demo", "on": $0]) })
              )
              .disabled(!s.demoAvailable && !s.demoOn)
            } footer: {
              Text(
                "Verbinden, rigs scannen, sturen en teruglezen werken, maar er gaat niets naar een echt apparaat. De pagina laadt opnieuw als je de demo aan- of uitzet."
              )
            }
          }
        } else {
          ProgressView()
        }
      }
      .navigationTitle("Verbinding")
      .navigationBarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .confirmationAction) { Button("Klaar") { dismiss() } }
      }
    }
    .presentationDetents([.medium, .large])
  }
}
