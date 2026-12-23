// The guitar the tone is for: a pickup type, or the player's own guitars with their name, type and output.

import SwiftUI
import TonePairCore

struct GuitarSheet: View {
  @Environment(AppModel.self) private var model
  @Environment(\.dismiss) private var dismiss

  var body: some View {
    List {
      if let guitars = model.guitars {
        Section {
          ForEach(guitars.mine) { own in
            HStack {
              choice(own.id, own.name, own.type, guitars.chosen)
              NavigationLink(value: own.id) { EmptyView() }.frame(width: 44).accessibilityLabel("\(t("guitar.edit")): \(own.name)")
            }
          }
          Button(t("guitar.add"), systemImage: "plus") { model.act("addGuitar", ["base": "hb", "name": ""]) }
        } header: {
          Text(t("guitar.mineTitle"))
        } footer: {
          Text(t("guitar.mineNote")).foregroundStyle(Theme.secondary)
        }
        .listRowBackground(Theme.panel)
        Section(t("guitar.types")) {
          ForEach(guitars.types) { choice($0.id, $0.name, $0.blurb, guitars.chosen) }
        }
        .listRowBackground(Theme.panel)
      }
    }
    .themedList()
    .navigationDestination(for: String.self) { GuitarEditor(id: $0) }
    .navigationTitle(t("guitar.sheet"))
    .navigationBarTitleDisplayMode(.inline)
    .toolbar { DoneButton() }
  }

  private func choice(_ id: String, _ name: String, _ note: String, _ chosen: String) -> some View {
    Button {
      model.act("guitar", ["id": id])
    } label: {
      HStack {
        VStack(alignment: .leading, spacing: 2) {
          Text(name).foregroundStyle(Theme.text)
          Text(note).font(.footnote).foregroundStyle(Theme.secondary)
        }
        Spacer()
        if id == chosen { Image(systemName: "checkmark").foregroundStyle(Theme.accentText).accessibilityHidden(true) }
      }
      .contentShape(.rect)
    }
    .buttonStyle(.plain)
    .accessibilityElement(children: .combine)
    .accessibilityAddTraits(id == chosen ? [.isButton, .isSelected] : .isButton)
  }
}

private struct GuitarEditor: View {
  @Environment(AppModel.self) private var model
  @Environment(\.dismiss) private var dismiss
  let id: String
  @State private var name = ""
  @State private var sure = false

  var body: some View {
    List {
      if let guitars = model.guitars, let guitar = guitars.mine.first(where: { $0.id == id }) {
        Section {
          TextField(t("guitar.nameLabel"), text: $name).onSubmit(rename)
          Picker(t("guitar.type"), selection: Binding { guitar.base } set: { model.act("editGuitar", ["id": id, "base": $0]) }) {
            ForEach(guitars.types) { Text($0.name).tag($0.id) }
          }
          Picker(t("app.output"), selection: Binding { guitar.trim } set: { model.act("editGuitar", ["id": id, "trim": $0]) }) {
            Text(t("guitar.quieter")).tag(-1)
            Text(t("guitar.usual")).tag(0)
            Text(t("guitar.louder")).tag(1)
          }
        }
        .listRowBackground(Theme.panel)
        Section { Button(t("guitar.removeLabel", ["name": guitar.name]), role: .destructive) { sure = true } }
          .listRowBackground(Theme.panel)
          .confirmationDialog(t("guitar.removeConfirm", ["name": guitar.name]), isPresented: $sure, titleVisibility: .visible) {
            Button(t("common.remove"), role: .destructive) {
              model.act("removeGuitar", ["id": id])
              dismiss()
            }
          }
          .onAppear { name = guitar.name }
      }
    }
    .themedList()
    .navigationTitle(name)
    .navigationBarTitleDisplayMode(.inline)
    .onDisappear(perform: rename)
  }

  private func rename() {
    guard let own = model.guitars?.mine.first(where: { $0.id == id }), !name.isEmpty, name != own.name else { return }
    model.act("editGuitar", ["id": id, "name": name])
  }
}
