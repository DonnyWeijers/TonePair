// ToneMatch for iPhone and iPad: the ToneMatch page, plus a test tab that shows what iOS reports about the FX100.

import ExternalAccessory
import SwiftUI

@main
struct ToneMatchApp: App {
  @StateObject private var link = AccessoryLink()

  var body: some Scene {
    WindowGroup {
      TabView {
        PageView(link: link)
          .ignoresSafeArea(edges: .bottom)
          .tabItem { Label("ToneMatch", systemImage: "guitars") }
        DiagnosticsView()
          .tabItem { Label("FX100-test", systemImage: "stethoscope") }
      }
      .environmentObject(link)
    }
  }
}

struct DiagnosticsView: View {
  @EnvironmentObject var link: AccessoryLink

  var body: some View {
    NavigationStack {
      List {
        Section("Accessoires die iOS deze app laat zien") {
          if link.accessories.isEmpty {
            Text(
              "Geen. iOS toont alleen accessoires die een van de opgegeven protocollen spreken. Staat de FX100 aan en gekoppeld in Instellingen > Bluetooth? Dan klopt het protocol nog niet (zie de README)."
            )
            .font(.footnote)
          }
          ForEach(link.accessories, id: \.connectionID) { a in
            VStack(alignment: .leading, spacing: 4) {
              Text(a.name).bold()
              Text(link.describe(a)).font(.footnote).textSelection(.enabled)
            }
          }
        }
        Section {
          Button("Zoek Bluetooth-accessoire…") {
            EAAccessoryManager.shared().showBluetoothAccessoryPicker(withNameFilter: nil) { err in
              if let err = err as NSError? {
                // EABluetoothAccessoryPickerError: 0 already connected, 1 not found, 2 cancelled, 3 failed
                let why = [0: "al verbonden", 1: "niets gevonden", 2: "gesloten zonder keuze", 3: "mislukt"][err.code]
                link.log("Kiezer: " + (why ?? err.localizedDescription))
              }
              link.refresh()
            }
          }
          Button("Luistertest (3 s, stuurt niets)") { link.listenTest() }
            .disabled(link.isOpen)
        }
        Section("Opgegeven protocollen") {
          ForEach(link.declared, id: \.self) { Text($0).font(.footnote.monospaced()) }
        }
        Section("Log") {
          ForEach(Array(link.lines.enumerated()), id: \.offset) { item in
            Text(item.element).font(.caption.monospaced()).textSelection(.enabled)
          }
        }
      }
      .navigationTitle("FX100-test")
      .toolbar {
        ToolbarItemGroup(placement: .navigationBarTrailing) {
          Button("Vernieuw") { link.refresh() }
          Button("Kopieer log") { UIPasteboard.general.string = link.lines.joined(separator: "\n") }
        }
      }
    }
  }
}
