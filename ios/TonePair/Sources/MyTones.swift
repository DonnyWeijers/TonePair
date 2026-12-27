// My tones: the saved tones by artist, saving one, sharing one, and the sheets for a tone or a file that came in.

import SwiftUI
import TonePairCore
import UniformTypeIdentifiers

struct MyTonesView: View {
  @Environment(AppModel.self) private var model
  @State private var filter = ""
  @State private var found: LibraryView?
  @State private var renaming: LibraryView.Tone?
  @State private var name = ""
  @State private var sharing: ShareView?
  @State private var adding: LibraryView.Tone?
  @State private var importing = false

  var body: some View {
    let list = filter.isEmpty ? model.library : found
    List {
      ForEach(list?.groups ?? [], id: \.artist) { group in
        Section(group.artist) {
          ForEach(group.tones) { row($0) }
        }
      }
      if let list, !list.groups.isEmpty { Text(t("app.tonesHint")).font(.footnote).foregroundStyle(Theme.secondary).listRowBackground(Color.clear) }
    }
    .themedList()
    .overlay {
      if model.library?.count == 0 {
        ContentUnavailableView {
          Label(t("lib.none"), systemImage: "bookmark")
        } description: {
          Text(t("lib.empty"))
        } actions: {
          Button(t("first.go")) { model.tab = .find }.buttonStyle(.main).frame(maxWidth: 280)
          Button(t("lib.import")) { importing = true }
        }
      } else if list?.groups.isEmpty == true {
        ContentUnavailableView(t("lib.nothing"), systemImage: "magnifyingglass")
      }
    }
    .navigationTitle(t("lib.title"))
    .searchable(text: $filter, prompt: t("lib.find"))
    .onChange(of: filter) { look() }
    .onChange(of: model.library) { look() }
    .toolbar {
      ToolbarItemGroup(placement: .topBarTrailing) {
        Button(t("app.newTone"), systemImage: "plus") { model.tab = .find }
        Button(t("app.more"), systemImage: "ellipsis") { model.sheet = .more }
      }
    }
    .alert(t("lib.rename"), isPresented: Binding { renaming != nil } set: { if !$0 { renaming = nil } }) {
      TextField(t("save.name"), text: $name)
      Button(t("app.set")) { if let renaming { model.act("rename", ["id": renaming.id, "name": name]) } }
      Button(t("app.cancel"), role: .cancel) {}
    }
    .sheet(isPresented: Binding { sharing != nil } set: { if !$0 { sharing = nil } }) {
      if let sharing { NavigationStack { ShareSheet(share: sharing) } }
    }
    .sheet(item: $adding) { tone in NavigationStack { ToSetlistSheet(tone: tone) }.presentationDetents([.medium, .large]) }
    .modifier(Importing(on: $importing))
  }

  private func look() { found = filter.isEmpty ? nil : model.now(LibraryView.self, "library", ["find": filter]) }

  private func row(_ tone: LibraryView.Tone) -> some View {
    Button {
      model.open("open", ["id": tone.id], in: .tones)
    } label: {
      HStack {
        VStack(alignment: .leading, spacing: 2) {
          Text(tone.title).font(.body.weight(.semibold)).foregroundStyle(Theme.text)
          Text(tone.facts).font(.subheadline).foregroundStyle(Theme.secondary)
        }
        Spacer()
        Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(Theme.secondary).accessibilityHidden(true)
      }
      .contentShape(.rect)
    }
    .buttonStyle(.plain)
    .listRowBackground(Theme.panel)
    .swipeActions(edge: .trailing) {
      Button(t("lib.delete"), systemImage: "trash", role: .destructive) { model.act("remove", ["id": tone.id]) }
      Button(t("app.setlist"), systemImage: "list.bullet") { adding = tone }.tint(.gray)
    }
    .contextMenu {
      Button(t("lib.share"), systemImage: "square.and.arrow.up") { sharing = model.now(ShareView.self, "share", ["id": tone.id]) }
      Button(t("lib.exportOne"), systemImage: "doc") { model.act("exportTone", ["id": tone.id]) }
      Button(t("lib.rename"), systemImage: "pencil") {
        name = tone.title
        renaming = tone
      }
      Button(t("lib.duplicate"), systemImage: "plus.square.on.square") { model.act("duplicate", ["id": tone.id]) }
      Button(t("lib.toSet"), systemImage: "list.bullet") { adding = tone }
      Button(t("lib.delete"), systemImage: "trash", role: .destructive) { model.act("remove", ["id": tone.id]) }
    }
  }
}

/// Reads a file with tones; what is in it shows first (Asks).
struct Importing: ViewModifier {
  @Environment(AppModel.self) private var model
  @Binding var on: Bool
  @State private var problem = ""

  func body(content: Content) -> some View {
    content
      .fileImporter(isPresented: $on, allowedContentTypes: [.json, .plainText]) { result in
        do {
          let url = try result.get()
          let open = url.startAccessingSecurityScopedResource()
          defer { if open { url.stopAccessingSecurityScopedResource() } }
          model.act("readFile", ["name": url.lastPathComponent, "text": try String(contentsOf: url, encoding: .utf8)])
          model.sheet = nil  // the sheet with what is in the file comes over the screen
        } catch { problem = error.localizedDescription }
      }
      .alert(problem, isPresented: Binding { !problem.isEmpty } set: { if !$0 { problem = "" } }) { Button("OK") {} }
  }
}

struct SaveSheet: View {
  @Environment(AppModel.self) private var model
  @Environment(\.dismiss) private var dismiss
  @State private var view: SaveView?
  @State private var scope = ""
  @State private var name = ""
  @State private var refused = false

  var body: some View {
    List {
      if let view {
        Section(t("save.for")) {
          ForEach(view.options, id: \.scope) { option in
            Choice(title: option.title, note: option.note, chosen: scope == option.scope) {
              scope = option.scope
              name = option.name
            }
            .listRowInsets(EdgeInsets())
          }
        }
        .listRowBackground(Theme.panel)
        Section { TextField(t("save.name"), text: $name) } header: { Text(t("save.name")) } footer: { Text("\(view.facts)\n\(t("save.belongs"))").foregroundStyle(Theme.secondary) }
          .listRowBackground(Theme.panel)
        if let old = view.options.first(where: { $0.scope == scope })?.replaces, !old.isEmpty {
          Section {
            Button(t("save.remove"), role: .destructive) {
              if model.now(Bool.self, "remove", ["id": old]) == true { dismiss() } else { refused = true }
            }
          }
          .listRowBackground(Theme.panel)
        }
      }
    }
    .themedList()
    .navigationTitle(t("save.title"))
    .navigationBarTitleDisplayMode(.inline)
    .toolbar {
      ToolbarItem(placement: .cancellationAction) { Button(t("app.cancel")) { dismiss() } }
      ToolbarItem(placement: .confirmationAction) {
        Button(t("save.go")) {
          if model.now(Bool.self, "save", ["scope": scope, "name": name]) == true { dismiss() } else { refused = true }
        }
        .disabled(view == nil)
      }
    }
    // the device is read or written at this moment
    .alert(t("short.busy"), isPresented: $refused) { Button("OK") {} }
    .onAppear {
      view = model.now(SaveView.self, "saveView")
      scope = view?.first ?? ""
      name = view?.options.first { $0.scope == scope }?.name ?? ""
    }
  }
}

struct ShareSheet: View {
  let share: ShareView

  var body: some View {
    ScrollView {
      VStack(spacing: 16) {
        Text(share.name).font(.title(24, .title2))
        Text(share.facts).foregroundStyle(Theme.secondary)
        if !share.code.isEmpty {
          Canvas { context, size in
            let cell = size.width / CGFloat(share.code.count + 8)
            context.fill(Path(CGRect(origin: .zero, size: size)), with: .color(.white))
            var dark = Path()
            for (y, row) in share.code.enumerated() {
              for (x, bit) in row.enumerated() where bit == "1" {
                dark.addRect(CGRect(x: CGFloat(x + 4) * cell, y: CGFloat(y + 4) * cell, width: cell + 0.3, height: cell + 0.3))
              }
            }
            context.fill(dark, with: .color(.black))
          }
          .frame(width: 260, height: 260)
          .clipShape(.rect(cornerRadius: Theme.radius))
          .accessibilityElement()
          .accessibilityLabel(t("share.qr"))
          Text(t("share.scan")).font(.footnote).foregroundStyle(Theme.secondary)
        }
        if let url = URL(string: share.link) {
          ShareLink(item: url, message: Text(share.message)) { Text(t("share.go")) }.buttonStyle(.main)
        }
        Text(t("share.note")).font(.footnote).foregroundStyle(Theme.secondary)
      }
      .multilineTextAlignment(.center)
      .frame(maxWidth: 480)
      .padding(16)
      .frame(maxWidth: .infinity)
    }
    .background(Theme.background)
    .foregroundStyle(Theme.text)
    .navigationTitle(t("share.title"))
    .navigationBarTitleDisplayMode(.inline)
    .toolbar { DoneButton() }
  }
}

private struct ToSetlistSheet: View {
  @Environment(AppModel.self) private var model
  @Environment(\.dismiss) private var dismiss
  let tone: LibraryView.Tone
  @State private var name = ""

  var body: some View {
    List {
      if !model.setlists.isEmpty {
        Section(t("lib.toSet")) {
          ForEach(model.setlists) { set in
            Button {
              model.act("addSong", ["id": set.id, "tone": tone.id])
              dismiss()
            } label: {
              VStack(alignment: .leading) {
                Text(set.name).foregroundStyle(Theme.text)
                Text(set.facts).font(.footnote).foregroundStyle(Theme.secondary)
              }
            }
          }
        }
        .listRowBackground(Theme.panel)
      }
      Section(t("set.toNew")) {
        TextField(t("set.name"), text: $name)
        Button(t("set.make")) {
          model.act("newSet", ["name": name, "tone": tone.id])
          dismiss()
        }
      }
      .listRowBackground(Theme.panel)
    }
    .themedList()
    .foregroundStyle(Theme.text)
    .navigationTitle(tone.title)
    .navigationBarTitleDisplayMode(.inline)
    .toolbar { ToolbarItem(placement: .cancellationAction) { Button(t("app.cancel")) { dismiss() } } }
    .onAppear { name = t("set.new", ["n": model.setlists.count + 1]) }
  }
}

// MARK: what came in

/// A tone from a link and a file with tones: nothing is saved until the player says so.
struct Asks: ViewModifier {
  @Environment(AppModel.self) private var model

  func body(content: Content) -> some View {
    content
      .sheet(isPresented: Binding { model.asks?.link != nil && model.sheet == nil } set: { if !$0 { model.act("closeLink") } }) {
        if let link = model.asks?.link { NavigationStack { LinkSheet(link: link) } }
      }
      .sheet(isPresented: Binding { model.asks?.file != nil && model.sheet == nil } set: { if !$0 { model.act("cancelImport") } }) {
        if let file = model.asks?.file { NavigationStack { FileSheet(file: file) } }
      }
  }
}

private struct LinkSheet: View {
  @Environment(AppModel.self) private var model
  let link: AsksView.Link

  var body: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 16) {
        Text(link.name).font(.title(24, .title2))
        Text(link.facts).foregroundStyle(Theme.secondary)
        CoreValues(core: link.core)
        if !link.guitar.isEmpty { Text(link.guitar).font(.subheadline) }
        if link.same { Text(t("shared.same")).font(.subheadline) } else if link.exists { Text("\(t("shared.exists")). \(link.mine)").font(.subheadline) }
        if link.same {
          Button(t("shared.open")) { finish("lookAtLink") }.buttonStyle(.main)
        } else {
          Button(t("shared.save")) { finish("saveLink", ["both": true]) }.buttonStyle(.main)
          if link.exists { Button(t("shared.replace")) { finish("saveLink", ["both": false]) }.buttonStyle(.second) }
          Button(t("shared.lookBtn")) { finish("lookAtLink") }.buttonStyle(.second)
        }
        Text(t("shared.note")).font(.footnote).foregroundStyle(Theme.secondary)
      }
      .frame(maxWidth: 520)
      .padding(16)
      .frame(maxWidth: .infinity)
    }
    .background(Theme.background)
    .foregroundStyle(Theme.text)
    .navigationTitle(t("shared.title"))
    .navigationBarTitleDisplayMode(.inline)
    .toolbar { ToolbarItem(placement: .cancellationAction) { Button(t("app.cancel")) { model.act("closeLink") } } }
  }

  private func finish(_ action: String, _ arguments: [String: Any] = [:]) {
    model.query = ""
    Task {
      if await model.ask(Bool.self, action, arguments) == true, model.tone != nil { model.showTone(in: .find) }
    }
  }
}

struct CoreValues: View {
  let core: [AsksView.Knob]
  var size: CGFloat = 48
  @Environment(\.dynamicTypeSize) private var textSize

  var body: some View {
    if textSize.isAccessibilitySize { rows } else { dials }
  }

  /// Large text: side by side the values run into each other.
  private var rows: some View {
    VStack(spacing: 8) {
      ForEach(core, id: \.label) { knob in
        HStack(spacing: 12) {
          DialFace(value: knob.value).frame(width: size, height: size)
          Text(knob.label).foregroundStyle(Theme.secondary)
          Spacer(minLength: 8)
          Text(knob.text).font(.value(16, .callout)).foregroundStyle(Theme.accentText)
        }
        .lineLimit(1).minimumScaleFactor(0.6)
        .accessibilityElement(children: .combine)
      }
    }.card()
  }

  private var dials: some View {
    HStack(alignment: .top, spacing: 4) {
      ForEach(core, id: \.label) { knob in
        VStack(spacing: 4) {
          DialFace(value: knob.value).frame(width: size, height: size)
          Text(knob.text).font(.value(16, .callout)).foregroundStyle(Theme.accentText)
          Text(knob.label).font(.caption).foregroundStyle(Theme.secondary)
        }
        .lineLimit(1).minimumScaleFactor(0.6)
        .frame(maxWidth: .infinity)
        .accessibilityElement(children: .combine)
      }
    }.card()
  }
}

private struct FileSheet: View {
  @Environment(AppModel.self) private var model
  let file: AsksView.File

  var body: some View {
    List {
      Section { Text(file.name).font(.headline) } footer: { Text(file.made).foregroundStyle(Theme.secondary) }.listRowBackground(Theme.panel)
      Section(t("imp.what")) { ForEach(file.lines, id: \.self) { Text($0) } }.listRowBackground(Theme.panel)
      if !file.exists.isEmpty {
        Section {
          Picker(t("app.existing"), selection: Binding { file.keep } set: { model.act("keep", ["how": $0]) }) {
            Text(t("imp.keepMine")).tag("mine")
            Text(t("imp.useFile")).tag("file")
            Text(t("imp.keepBoth")).tag("both")
          }
        } footer: {
          Text(file.exists.joined(separator: ", ")).foregroundStyle(Theme.secondary)
        }
        .listRowBackground(Theme.panel)
      }
      if !file.out.isEmpty { Section { ForEach(file.out, id: \.self) { Text($0).font(.footnote) } }.listRowBackground(Theme.panel) }
      Section {
        Button(file.go.isEmpty ? t("imp.nothing") : file.go) { model.act("runImport") }.buttonStyle(.main).disabled(file.go.isEmpty).listRowInsets(EdgeInsets())
      } footer: {
        Text(t("imp.note")).foregroundStyle(Theme.secondary)
      }
      .listRowBackground(Color.clear)
    }
    .themedList()
    .foregroundStyle(Theme.text)
    .navigationTitle(t("imp.title"))
    .navigationBarTitleDisplayMode(.inline)
    .toolbar { ToolbarItem(placement: .cancellationAction) { Button(t("app.cancel")) { model.act("cancelImport") } } }
  }
}
