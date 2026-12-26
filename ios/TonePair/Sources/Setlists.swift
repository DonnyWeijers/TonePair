// Setlists: the lists, one list with its songs, and playing one.

import SwiftUI
import TonePairCore

struct SetlistsView: View {
  @Environment(AppModel.self) private var model
  @State private var making = false
  @State private var name = ""

  var body: some View {
    List {
      ForEach(model.setlists) { set in
        NavigationLink(value: Route.setlist(set.id)) {
          VStack(alignment: .leading, spacing: 2) {
            Text(set.name).font(.body.weight(.semibold))
            Text(set.facts).font(.subheadline).foregroundStyle(Theme.secondary)
          }
        }
        .listRowBackground(Theme.panel)
        .swipeActions {
          Button(t("lib.delete"), systemImage: "trash", role: .destructive) { model.act("removeSet", ["id": set.id]) }
        }
        .contextMenu {
          Button(t("set.export"), systemImage: "square.and.arrow.up") { model.act("exportSet", ["id": set.id]) }
          Button(t("lib.delete"), systemImage: "trash", role: .destructive) { model.act("removeSet", ["id": set.id]) }
        }
      }
    }
    .themedList()
    .overlay {
      if model.setlists.isEmpty {
        ContentUnavailableView {
          Label(t("set.none"), systemImage: "list.bullet")
        } description: {
          Text(t("set.empty"))
        } actions: {
          Button(t("set.create"), action: make).buttonStyle(.main).frame(maxWidth: 280)
        }
      }
    }
    .navigationTitle(t("set.title"))
    .toolbar { ToolbarItem(placement: .topBarTrailing) { Button(t("set.create"), systemImage: "plus", action: make) } }
    .onChange(of: model.makingSetlist, initial: true) {
      if model.makingSetlist { make() }
      model.makingSetlist = false
    }
    .alert(t("set.create"), isPresented: $making) {
      TextField(t("set.name"), text: $name)
      Button(t("set.make")) { model.act("newSet", ["name": name]) }
      Button(t("app.cancel"), role: .cancel) {}
    }
  }

  private func make() {
    name = t("set.new", ["n": model.setlists.count + 1])
    making = true
  }
}

struct SetlistScreen: View {
  @Environment(AppModel.self) private var model
  @Environment(\.accessibilityReduceMotion) private var still
  let id: String
  @State private var adding = false
  @State private var renaming = false
  @State private var name = ""
  /// The song a widget opened, for a moment.
  @State private var marked: Int?

  var body: some View {
    let set = model.setlists.first { $0.id == id }
    ScrollViewReader { list in
      List {
        if let set {
          Section {
            ForEach(Array(set.songs.enumerated()), id: \.offset) { n, song in
              HStack(spacing: 12) {
                Text("\(n + 1)").font(.value(15, .subheadline)).foregroundStyle(Theme.secondary).frame(minWidth: 24)
                VStack(alignment: .leading, spacing: 2) {
                  Text(song.title).font(.body.weight(.semibold))
                  Text(song.hasTone ? song.facts : t("set.noTone")).font(.subheadline).foregroundStyle(Theme.secondary)
                }
              }
              .accessibilityElement(children: .combine)
              .listRowBackground(n == marked ? Theme.accent.opacity(0.18) : Theme.panel)
            }
            .onMove { from, to in
              guard let first = from.first, first != to, first + 1 != to else { return }
              model.act("moveSong", ["id": id, "from": first, "to": to > first ? to - 1 : to])
            }
            .onDelete { $0.first.map { model.act("removeSong", ["id": id, "n": $0]) } }
            Button(t("set.add"), systemImage: "plus") { adding = true }
          }
          .listRowBackground(Theme.panel)
        }
      }
      .themedList()
      .task(id: model.songToShow) {
        guard let place = model.songToShow, place.setlist == id else { return }
        let song = place.song
        try? await Task.sleep(for: .milliseconds(400)) // the list has to be there
        if Task.isCancelled { return }
        withAnimation(still ? nil : .default) {
          list.scrollTo(song, anchor: .center)
          marked = song
        }
        try? await Task.sleep(for: .seconds(2))
        withAnimation(still ? nil : .default) { marked = nil }
        if !Task.isCancelled { model.songToShow = nil }
      }
    }
    .navigationTitle(set?.name ?? "")
    .toolbar(.hidden, for: .tabBar)
    .deviceButton()
    .toolbar {
      ToolbarItem(placement: .topBarTrailing) {
        Menu(t("app.more"), systemImage: "ellipsis") {
          Button(t("lib.rename"), systemImage: "pencil") {
            name = set?.name ?? ""
            renaming = true
          }
          Button(t("set.export"), systemImage: "square.and.arrow.up") { model.act("exportSet", ["id": id]) }
          Button(t("lib.delete"), systemImage: "trash", role: .destructive) {
            model.act("removeSet", ["id": id])
            model.paths[.setlists] = []
          }
        }
      }
      ToolbarItem(placement: .topBarTrailing) { EditButton() }
    }
    .safeAreaInset(edge: .bottom, spacing: 0) {
      Button(t("set.start"), systemImage: "play.fill") { model.startPlaying(id) }
        .buttonStyle(.main).disabled(set?.songs.isEmpty != false)
        .frame(maxWidth: 600).padding(16).frame(maxWidth: .infinity).background(.bar)
    }
    .sheet(isPresented: $adding) { NavigationStack { AddSongs(id: id) } }
    .alert(t("lib.rename"), isPresented: $renaming) {
      TextField(t("set.name"), text: $name)
      Button(t("app.set")) { model.act("renameSet", ["id": id, "name": name]) }
      Button(t("app.cancel"), role: .cancel) {}
    }
  }
}

private struct AddSongs: View {
  @Environment(AppModel.self) private var model
  let id: String
  @State private var filter = ""
  @State private var view: AddView?

  var body: some View {
    List {
      if let view {
        if !view.tones.isEmpty { Section(t("set.addTones")) { ForEach(view.tones) { song in row(song, ["tone": song.id]) } }.listRowBackground(Theme.panel) }
        if !view.recent.isEmpty {
          Section(t("set.addRecent")) { ForEach(view.recent) { song in row(song, ["recent": Int(song.id) ?? -1]) } }.listRowBackground(Theme.panel)
        }
      }
    }
    .themedList()
    .foregroundStyle(Theme.text)
    .overlay {
      if let view, view.tones.isEmpty, view.recent.isEmpty {
        ContentUnavailableView(t(filter.isEmpty ? "set.nothingYet" : "set.nothing"), systemImage: "music.note.list")
      }
    }
    .searchable(text: $filter, prompt: t("lib.find"))
    .navigationTitle(t("set.add"))
    .navigationBarTitleDisplayMode(.inline)
    .toolbar { DoneButton() }
    .onAppear(perform: look)
    .onChange(of: filter) { look() }
    .onChange(of: model.setlists) { look() }
  }

  private func look() { view = model.now(AddView.self, "addView", ["id": id, "find": filter]) }

  private func row(_ song: AddView.Song, _ what: [String: Any]) -> some View {
    Button {
      model.act("addSong", what.merging(["id": id]) { $1 })
    } label: {
      HStack {
        VStack(alignment: .leading, spacing: 2) {
          Text(song.title)
          Text(song.facts).font(.footnote).foregroundStyle(Theme.secondary)
        }
        Spacer()
        Image(systemName: song.added ? "checkmark" : "plus.circle").foregroundStyle(song.added ? Theme.verified : Theme.accentText).accessibilityHidden(true)
      }
      .contentShape(.rect)
    }
    .buttonStyle(.plain)
    .accessibilityElement(children: .combine)
    .accessibilityAddTraits(song.added ? [.isButton, .isSelected] : .isButton)
  }
}

// MARK: playing

struct PlayingView: View {
  @Environment(AppModel.self) private var model
  @State private var sheet: Sheet?

  var body: some View {
    NavigationStack {
      if let play = model.play { content(play) }
    }
    .foregroundStyle(Theme.text)
    .tint(Theme.accentText)
    .sheet(item: $sheet) { SheetView(sheet: $0) }
  }

  private func content(_ play: PlayView) -> some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 16) {
        VStack(alignment: .leading, spacing: 4) {
          Text(play.position).font(.subheadline.weight(.semibold)).foregroundStyle(Theme.accentText)
          Text(play.title).font(.title(34, .largeTitle)).minimumScaleFactor(0.6).accessibilityAddTraits(.isHeader)
          Text([play.artist, play.type].filter { !$0.isEmpty }.joined(separator: " · ")).font(.title3).foregroundStyle(Theme.secondary)
        }
        CoreValues(core: play.core, size: 52)
        HStack {
          StatusLine(status: play.status)
          if play.hasReport { Button(t("app.show")) { sheet = .report }.font(.subheadline).buttonStyle(.small(.trailing)) }
        }
        if play.showAuto {
          Toggle(isOn: Binding { play.auto } set: { model.act("playAuto", ["on": $0]) }) {
            VStack(alignment: .leading, spacing: 2) {
              Text(t("play.auto")).font(.body.weight(.semibold))
              Text(play.autoNote).font(.footnote).foregroundStyle(Theme.secondary)
            }
          }
          .tint(Theme.verified)
          .disabled(!play.canAuto || model.locked)
          .card()
        }
        VStack(alignment: .leading, spacing: 0) {
          ForEach(Array(play.songs.enumerated()), id: \.offset) { n, song in
            if n > 0 { Divider() }
            Button { model.act("playJump", ["n": n]) } label: {
              HStack {
                VStack(alignment: .leading, spacing: 2) {
                  Text(song.title).font(.body.weight(n == play.at ? .bold : .regular))
                  Text(song.facts).font(.footnote).foregroundStyle(Theme.secondary)
                }
                Spacer()
                if n == play.at {
                  Text(t("play.now")).font(.caption.weight(.semibold)).foregroundStyle(Theme.accentText)
                } else if song.sent {
                  Label(t("play.wasSent"), systemImage: "checkmark").font(.caption).foregroundStyle(Theme.verified)
                }
              }
              .padding(.vertical, 10).frame(minHeight: 44).contentShape(.rect)
            }
            .buttonStyle(.plain)
            .disabled(model.locked)
          }
        }.card()
      }
      .padding(16)
      .frame(maxWidth: 720)
      .frame(maxWidth: .infinity)
    }
    .background(Theme.background)
    .navigationTitle(play.name)
    .navigationBarTitleDisplayMode(.inline)
    .toolbar {
      ToolbarItem(placement: .cancellationAction) { Button(t("play.end")) { model.act("playEnd") }.disabled(model.locked).accessibilityLabel(t("play.close")) }
      ToolbarItem(placement: .topBarTrailing) {
        if let device = model.device {
          Button(device.chip, systemImage: "cable.connector") { sheet = .device }.labelStyle(.titleAndIcon).font(.footnote.weight(.semibold))
        }
      }
    }
    .safeAreaInset(edge: .bottom, spacing: 0) { bar(play) }
    .alert(play.ask?.title ?? "", isPresented: Binding { model.play?.ask != nil } set: { _ in }) {
      Button(t("play.yes")) { model.act("playAnswer", ["yes": true]) }
      Button(t("play.no"), role: .cancel) { model.act("playAnswer", ["yes": false]) }
    } message: {
      Text(play.ask?.note ?? "")
    }
  }

  private func bar(_ play: PlayView) -> some View {
    VStack(spacing: 8) {
      if !play.op.isEmpty {
        let main = Button(play.op == "wait" ? model.bar?.main ?? play.main : play.main) {
          if play.op == "send" { model.act("playSend") } else { sheet = .device }
        }
        .disabled(play.op == "wait")
        if play.auto { main.buttonStyle(.second) } else { main.buttonStyle(.main) }
      }
      HStack(spacing: 8) {
        Button(play.previousLabel, systemImage: "chevron.left") { model.act("playStep", ["by": -1]) }
          .lineLimit(1).minimumScaleFactor(0.5)
          .buttonStyle(.second).disabled(!play.previous || model.locked).keyboardShortcut(.leftArrow, modifiers: [])
        Button { model.act("playStep", ["by": 1]) } label: {
          VStack(spacing: 2) {
            Text(play.nextLabel).lineLimit(1).minimumScaleFactor(0.5)
            Text(play.nextSong).font(.caption).lineLimit(1).opacity(0.8)
          }
        }
        .buttonStyle(NextStyle(main: play.auto || play.op.isEmpty)).disabled(!play.next || model.locked).keyboardShortcut(.rightArrow, modifiers: [])
      }
      // a page-turner pedal sends page or arrow keys
      .background {
        Group {
          Button("") { model.act("playStep", ["by": 1]) }.keyboardShortcut(.downArrow, modifiers: []).disabled(!play.next || model.locked)
          Button("") { model.act("playStep", ["by": 1]) }.keyboardShortcut(.pageDown, modifiers: []).disabled(!play.next || model.locked)
          Button("") { model.act("playStep", ["by": -1]) }.keyboardShortcut(.upArrow, modifiers: []).disabled(!play.previous || model.locked)
          Button("") { model.act("playStep", ["by": -1]) }.keyboardShortcut(.pageUp, modifiers: []).disabled(!play.previous || model.locked)
        }
        .opacity(0).accessibilityHidden(true)
      }
    }
    .frame(maxWidth: 688)
    .padding(.horizontal, 16).padding(.vertical, 10)
    .frame(maxWidth: .infinity)
    .background(.bar)
  }

  private struct NextStyle: ButtonStyle {
    let main: Bool
    func makeBody(configuration: Configuration) -> some View {
      if main { MainButtonStyle().makeBody(configuration: configuration) } else { SecondButtonStyle().makeBody(configuration: configuration) }
    }
  }
}
