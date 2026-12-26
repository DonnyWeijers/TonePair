// What is around the screens: tabs on the iPhone and in a narrow window, a sidebar on the iPad, the sheets and the line with Undo.

import SwiftUI
import TonePairCore

struct RootView: View {
  @Environment(AppModel.self) private var model
  @Environment(\.horizontalSizeClass) private var width
  @Environment(\.scenePhase) private var scene

  var body: some View {
    @Bindable var model = model
    Group {
      switch model.phase {
      case .starting: Theme.background.ignoresSafeArea()
      case .failed(let text):
        ContentUnavailableView("TonePair", systemImage: "exclamationmark.triangle", description: Text(text))
      case .ready:
        #if DEBUG
          if model.gallery { WidgetGallery() } else if width == .regular { PadRoot() } else { PhoneRoot() }
        #else
          if width == .regular { PadRoot() } else { PhoneRoot() }
        #endif
      }
    }
    .foregroundStyle(Theme.text)
    .overlay(alignment: .bottom) { SaidLine().padding(.bottom, 88) }
    .sheet(item: $model.sheet) { SheetView(sheet: $0) }
    .fullScreenCover(isPresented: $model.firstRun) { FirstRunView() }
    .fullScreenCover(isPresented: $model.playing) { PlayingView() }
    .modifier(Asks())
    .modifier(Joining(over: nil))
    // to iCloud before iOS stops the app, and what came in while it was away
    .onChange(of: scene) { if model.cloud?.isOn == true { model.act("cloudChanged") } }
    .alert(t("app.notStored"), isPresented: $model.storageFailed) {
      Button("OK") {}
    } message: {
      Text(t("app.notStoredText"))
    }
  }
}

private struct PhoneRoot: View {
  @Environment(AppModel.self) private var model

  var body: some View {
    @Bindable var model = model
    TabView(selection: $model.tab) {
      SwiftUI.Tab(t("app.find"), systemImage: "magnifyingglass", value: Place.find) {
        NavigationStack(path: model.path(.find)) { FindView_().routes(.find) }
      }
      SwiftUI.Tab(t("lib.title"), systemImage: "bookmark", value: Place.tones) {
        NavigationStack(path: model.path(.tones)) { MyTonesView().routes(.tones) }
      }
      SwiftUI.Tab(t("set.title"), systemImage: "list.bullet", value: Place.setlists) {
        NavigationStack(path: model.path(.setlists)) { SetlistsView().routes(.setlists) }
      }
    }
  }
}

extension View {
  func routes(_ place: Place) -> some View {
    navigationDestination(for: Route.self) { route in
      switch route {
      case .tone: ToneScreen()
      case .setlist(let id): SetlistScreen(id: id)
      }
    }
  }

  /// The device in the toolbar of every screen.
  func deviceButton() -> some View {
    toolbar { ToolbarItem(placement: .topBarTrailing) { DeviceButton() } }
  }
}

/// The device and how it is: a symbol and a word.
struct DeviceButton: View {
  @Environment(AppModel.self) private var model

  var body: some View {
    if let device = model.device {
      Button {
        model.sheet = .device
      } label: {
        HStack(spacing: 6) {
          Image(systemName: device.lamp == "ok" ? "checkmark" : device.lamp == "err" ? "exclamationmark.triangle" : device.link == "none" ? "hand.raised" : "cable.connector")
            .foregroundStyle(device.lamp == "ok" ? Theme.verified : device.lamp == "err" ? Theme.failed : Theme.secondary)
          Text(device.chip).lineLimit(1).truncationMode(.tail).frame(maxWidth: 180).fixedSize(horizontal: true, vertical: false)
        }
        .font(.footnote.weight(.semibold))
        .foregroundStyle(Theme.text)
      }
      .accessibilityLabel("\(t("conn.title")): \(device.name), \(device.state)")
    }
  }
}

// MARK: the iPad

private struct PadRoot: View {
  @Environment(AppModel.self) private var model
  @State private var columns = NavigationSplitViewVisibility.automatic
  @State private var finding = false
  private var nothing: Bool { model.tab == .find && model.tone == nil }

  var body: some View {
    NavigationSplitView(columnVisibility: $columns) {
      PadSidebar(finding: $finding).navigationSplitViewColumnWidth(min: 280, ideal: 320, max: 380)
    } detail: {
      switch model.tab {
      case .find:
        NavigationStack {
          if model.tone == nil {
            ContentUnavailableView {
              Label(t("app.find"), systemImage: "magnifyingglass")
            } description: {
              Text(t("app.findText"))
            } actions: {
              if columns != .all { Button(t("app.find")) { columns = .all }.buttonStyle(.borderedProminent).tint(Theme.accent).foregroundStyle(Theme.onAccent) }
            }
              .frame(maxWidth: .infinity, maxHeight: .infinity).background(Theme.background).deviceButton()
          } else {
            ToneScreen()
          }
        }
      case .tones: NavigationStack(path: model.path(.tones)) { MyTonesView().routes(.tones) }
      case .setlists: NavigationStack(path: model.path(.setlists)) { SetlistsView().routes(.setlists) }
      }
    }
    .background {
      FindKey {
        columns = .all
        finding = true
      }
    }
    // Upright the system hides the sidebar, and the search is in it: show it until there is something to look at.
    .onAppear { if nothing { columns = .all } }
    .onChange(of: [model.tab.rawValue, model.tone?.artist, model.tone?.title]) { columns = nothing ? .all : .automatic }
  }
}

private struct PadSidebar: View {
  @Environment(AppModel.self) private var model
  @Binding var finding: Bool

  var body: some View {
    @Bindable var model = model
    List {
      if model.query.isEmpty {
        Section {
          row(.find, t("app.find"), "magnifyingglass", nil)
          row(.tones, t("lib.title"), "bookmark", model.library?.count)
          row(.setlists, t("set.title"), "list.bullet", model.setlists.count)
        }
        HearButton()
      }
      SongLists()
    }
    .listStyle(.sidebar)
    .scrollContentBackground(.hidden)
    // always in the same place, next to the tone that is open
    .safeAreaInset(edge: .bottom) {
      if model.query.isEmpty {
        MusicRow()
          .padding(12)
          .background(Theme.raised, in: .rect(cornerRadius: Theme.radius))
          .overlay(RoundedRectangle(cornerRadius: Theme.radius).strokeBorder(Theme.line))
          .padding(12)
          .background(Theme.panel)
      }
    }
    .background(Theme.panel)
    .navigationTitle("TonePair")
    .modifier(SongSearch(wanted: $finding))
    .toolbar {
      ToolbarItem(placement: .topBarTrailing) {
        Button(t("app.more"), systemImage: "ellipsis") { model.sheet = .more }
      }
    }
  }

  private func row(_ place: Place, _ title: String, _ symbol: String, _ count: Int?) -> some View {
    Button {
      model.tab = place
      model.paths[place] = []
    } label: {
      HStack {
        Label(title, systemImage: symbol).foregroundStyle(model.tab == place ? Theme.accentText : Theme.text)
        Spacer()
        if let count, count > 0 { Text("\(count)").foregroundStyle(Theme.secondary) }
      }
      .frame(minHeight: 36)
    }
    .listRowBackground(model.tab == place ? Theme.accent.opacity(0.18) : Color.clear)
    .accessibilityAddTraits(model.tab == place ? .isSelected : [])
  }
}

// MARK: over the screens

/// What was done, for five seconds, with Undo when there is one.
private struct SaidLine: View {
  @Environment(AppModel.self) private var model
  @Environment(\.accessibilityReduceMotion) private var still

  var body: some View {
    ZStack {
      if let said = model.said {
        HStack(spacing: 12) {
          Text(said.text).font(.subheadline).frame(maxWidth: .infinity, alignment: .leading)
          if said.undo {
            Button(t("lib.undo"), systemImage: "arrow.uturn.backward") { model.act("undo") }
              .font(.subheadline.weight(.semibold)).foregroundStyle(Theme.accentText).frame(minHeight: 44)
          }
        }
        .padding(.horizontal, 16).padding(.vertical, 6)
        .background(Theme.raised, in: .rect(cornerRadius: Theme.radius))
        .overlay(RoundedRectangle(cornerRadius: Theme.radius).strokeBorder(Theme.line))
        .shadow(color: .black.opacity(0.25), radius: 12, y: 4)
        .frame(maxWidth: 520)
        .padding(.horizontal, 16)
        .transition(still ? .opacity : .move(edge: .bottom).combined(with: .opacity))
        .task(id: said.id) {
          AccessibilityNotification.Announcement(said.text).post()
          // with VoiceOver there is more time to reach Undo
          try? await Task.sleep(for: .seconds(UIAccessibility.isVoiceOverRunning ? 15 : 5))
          if !Task.isCancelled { model.act("said") }
        }
      }
    }
    .animation(still ? nil : .default, value: model.said?.id)
  }
}

struct SheetView: View {
  let sheet: Sheet

  var body: some View {
    NavigationStack {
      switch sheet {
      case .device: DeviceSheet()
      case .guitar: GuitarSheet()
      case .save: SaveSheet()
      case .report: CheckSheet()
      case .more: MoreSheet()
      case .hear: HearSheet()
      case .problem: ProblemSheet()
      case .match: MatchScreen()
      }
    }
    .presentationDetents(sheet == .save || sheet == .hear ? [.medium, .large] : [.large])
    .presentationDragIndicator(.visible)
    .foregroundStyle(Theme.text)
    .tint(Theme.accentText)
  }
}

struct DoneButton: ToolbarContent {
  @Environment(\.dismiss) private var dismiss
  var body: some ToolbarContent {
    ToolbarItem(placement: .confirmationAction) { Button(t("app.done")) { dismiss() } }
  }
}
