// The sideload build's second tab: what iOS reports about the FX100, a listen test and the app log. Not in the App
// Store build (project.yml leaves this file out): Guideline 2.2 keeps test screens out of the store.

import ExternalAccessory
import SwiftUI

struct DiagnosticsView: View {
  @EnvironmentObject var link: AccessoryLink
  @EnvironmentObject var log: AppLog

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
          ForEach(Array(log.lines.enumerated()), id: \.offset) { item in
            Text(item.element).font(.caption.monospaced()).textSelection(.enabled)
          }
        }
      }
      .navigationTitle("FX100-test")
      .toolbar {
        ToolbarItemGroup(placement: .navigationBarTrailing) {
          Button("Vernieuw") { link.refresh() }
          Button("Kopieer log") { UIPasteboard.general.string = log.text }
        }
      }
    }
  }
}
