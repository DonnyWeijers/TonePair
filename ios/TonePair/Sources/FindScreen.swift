// Find: search as you type, with results, no result, offline, and the recent songs and examples when nothing is typed.

import SwiftUI
import TonePairCore

struct FindView_: View {
  @Environment(AppModel.self) private var model

  var body: some View {
    List {
      if model.query.isEmpty {
        Section {
          HearButton()
          MusicRow()
        }
      }
      SongLists()
    }
    .listStyle(.insetGrouped)
    .themedList()
    .navigationTitle(t("app.find"))
    .modifier(SongSearch())
    .deviceButton()
  }
}

/// The search field. The search starts after a pause in typing. Command-F goes to it.
struct SongSearch: ViewModifier {
  /// Set by the iPad's Command-F, which works when the sidebar with this field is hidden too.
  var wanted: Binding<Bool>?
  @FocusState private var focused: Bool
  @Environment(AppModel.self) private var model
  @Environment(\.horizontalSizeClass) private var width

  func body(content: Content) -> some View {
    @Bindable var model = model
    content
      .searchable(
        text: $model.query, placement: width == .regular ? .sidebar : .navigationBarDrawer(displayMode: .always), prompt: t("search.field"))
      .searchFocused($focused)
      .background { if wanted == nil { FindKey { focused = true } } }
      .onChange(of: wanted?.wrappedValue) {
        guard wanted?.wrappedValue == true else { return }
        focused = true
        wanted?.wrappedValue = false
      }
      .autocorrectionDisabled()
      .onSubmit(of: .search) { search() }
      .task(id: model.query) {
        guard !model.query.trimmingCharacters(in: .whitespaces).isEmpty else {
          model.act("clearSearch")
          return
        }
        try? await Task.sleep(for: .milliseconds(600))
        if !Task.isCancelled { search() }
      }
  }

  private func search() { model.act("search", ["text": model.query]) }
}

/// Command-F on a hardware keyboard. The button itself is not seen.
struct FindKey: View {
  @Environment(AppModel.self) private var model
  let find: () -> Void
  var body: some View {
    Button(t("app.find"), action: find).keyboardShortcut(model.covered ? nil : KeyboardShortcut("f")).opacity(0).accessibilityHidden(true)
  }
}

struct HearButton: View {
  @Environment(AppModel.self) private var model
  var body: some View {
    SourceRow(title: t("hear.btn"), text: t("hear.hold"), symbol: "waveform") { model.sheet = .hear }
      .listRowBackground(Theme.panel)
  }
}

/// A way to a song other than the search. Without an action it only tells something.
struct SourceRow: View {
  let title: String
  let text: String
  let symbol: String
  var action: (() -> Void)?

  var body: some View {
    if let action {
      Button(action: action) { row }
        .buttonStyle(.plain)
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isButton)
    } else {
      row.accessibilityElement(children: .combine)
    }
  }

  private var row: some View {
    HStack(spacing: 12) {
      Image(systemName: symbol).font(.title3).foregroundStyle(Theme.accentText).frame(width: 44, height: 44)
        .background(Theme.accent.opacity(0.18), in: .rect(cornerRadius: 8)).accessibilityHidden(true)
      VStack(alignment: .leading, spacing: 2) {
        Text(title).font(.body.weight(.semibold)).foregroundStyle(Theme.text).lineLimit(2)
        Text(text).font(.subheadline).foregroundStyle(Theme.secondary)
      }
      Spacer(minLength: 4)
      if action != nil {
        Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(Theme.secondary).accessibilityHidden(true)
      }
    }
    .contentShape(.rect)
  }
}

struct SongLists: View {
  @Environment(AppModel.self) private var model

  var body: some View {
    if let find = model.find {
      let typed = !model.query.trimmingCharacters(in: .whitespaces).isEmpty
      if find.busy {
        HStack(spacing: 12) {
          ProgressView()
          Text(find.status.text.isEmpty ? t("search.looking") : find.status.text).foregroundStyle(Theme.secondary)
        }
        .listRowBackground(Color.clear)
        .accessibilityElement(children: .combine)
      } else if typed && !find.status.text.isEmpty {
        StatusLine(status: find.status).listRowBackground(Color.clear)
      }
      if typed, let failed = find.failed { FailedCard(failed: failed) }
      if typed && !find.results.isEmpty {
        Section(find.title) {
          ForEach(Array(find.results.enumerated()), id: \.offset) { n, song in
            SongRow(song: song) { model.open("pick", ["n": n], in: .find) }
          }
        }
      }
      if !typed || find.failed != nil && find.failed?.why != "none" {
        if !find.recent.isEmpty {
          Section {
            ForEach(Array(find.recent.enumerated()), id: \.offset) { n, song in
              SongRow(song: song) { model.open("pickRecent", ["n": n], in: .find) }
            }
          } header: {
            HStack {
              Text(t("app.recent"))
              Spacer()
              Button(t("app.clear")) { model.act("clearRecent") }.font(.footnote).buttonStyle(.small(.trailing)).textCase(nil)
            }
          }
        } else if !typed {
          Section(t("home.examples")) {
            ForEach(Array(find.examples.enumerated()), id: \.offset) { n, song in
              SongRow(song: song) { model.open("pickExample", ["n": n], in: .find) }
            }
          }
        }
      }
    }
  }
}

/// No cover: Apple asks for its badge next to each, and a list has no room for that.
struct SongRow: View {
  let song: FindView.Song
  let open: () -> Void

  var body: some View {
    Button(action: open) {
      HStack(spacing: 12) {
        VStack(alignment: .leading, spacing: 2) {
          Text(song.title).font(.body.weight(.semibold)).foregroundStyle(Theme.text).lineLimit(2)
          Text(song.facts).font(.subheadline).foregroundStyle(Theme.secondary).lineLimit(2)
        }
        Spacer(minLength: 4)
        if song.saved { Image(systemName: "bookmark").foregroundStyle(Theme.accentText).accessibilityLabel(t("saved.mark")) }
        Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(Theme.secondary).accessibilityHidden(true)
      }
      .contentShape(.rect)
    }
    .buttonStyle(.plain)
    .listRowBackground(Theme.panel)
    .accessibilityElement(children: .combine)
    .accessibilityAddTraits(.isButton)
  }
}

private struct FailedCard: View {
  @Environment(AppModel.self) private var model
  let failed: FindView.Failed

  var body: some View {
    Section {
      VStack(alignment: .leading, spacing: 12) {
        Label {
          VStack(alignment: .leading, spacing: 4) {
            Text(failed.title).font(.headline)
            Text(failed.text).font(.subheadline).foregroundStyle(Theme.secondary)
          }
        } icon: {
          Image(systemName: failed.why == "none" ? "magnifyingglass" : "wifi.slash").foregroundStyle(Theme.accentText).accessibilityHidden(true)
        }
        if failed.why == "none" {
          Button(t("fail.pick"), action: own).buttonStyle(.main)
          DisclosureGroup(t("fail.tips")) {
            ForEach(failed.tips, id: \.self) { tip in
              Text(tip).font(.subheadline).foregroundStyle(Theme.secondary).frame(maxWidth: .infinity, alignment: .leading).padding(.top, 4)
            }
          }
        } else {
          Button(t("fail.retry")) { model.act("search", ["text": model.query]) }.buttonStyle(.main)
          Button(t("fail.pick"), action: own).buttonStyle(.second)
        }
      }
      .padding(.vertical, 4)
      .listRowBackground(Theme.panel)
    }
  }

  private func own() {
    model.act("ownType")
    model.showTone(in: .find)
  }
}

// MARK: hearing a song

struct HearSheet: View {
  @Environment(AppModel.self) private var model
  @Environment(\.dismiss) private var dismiss
  private enum Now: Equatable {
    case listening
    case found(HeardSong)
    case failed(String)
  }
  @Environment(\.accessibilityReduceMotion) private var still
  @State private var now = Now.listening
  @State private var attempt = 0

  var body: some View {
    ScrollView {
      VStack(spacing: 16) {
        switch now {
        case .listening:
          Image(systemName: "waveform").font(.system(size: 56)).foregroundStyle(Theme.accentText).symbolEffect(.variableColor.iterative, isActive: !still).padding(.top, 24).accessibilityHidden(true)
          Text(t("hear.listening")).font(.title(24, .title2)).accessibilityAddTraits(.isHeader)
          Text(t("hear.hold")).foregroundStyle(Theme.secondary)
          Text(t("hear.how")).font(.footnote).foregroundStyle(Theme.secondary)
        case .found(let song):
          Text(t("hear.found")).font(.footnote.weight(.semibold)).foregroundStyle(Theme.accentText)
          CoverImage(address: song.artwork, size: 120)
          Text(song.title).font(.title(24, .title2)).accessibilityAddTraits(.isHeader)
          Text([song.artist, song.type].filter { !$0.isEmpty }.joined(separator: " · ")).foregroundStyle(Theme.secondary)
          MusicBadge(page: song.page)
          Button(t("hear.get")) {
            dismiss()
            model.open("pickHeard", [:], in: .find)
          }.buttonStyle(.main)
          Button(t("hear.notThis"), action: again).buttonStyle(.second)
        case .failed(let why):
          Image(systemName: why == "blocked" ? "mic.slash" : "questionmark.circle").font(.system(size: 44)).foregroundStyle(Theme.secondary).padding(.top, 16).accessibilityHidden(true)
          Text(t("hear.\(why)")).font(.title(22, .title3)).accessibilityAddTraits(.isHeader)
          Text(t("hear.\(why)Text")).foregroundStyle(Theme.secondary)
          if why == "blocked" {
            Button(t("fail.mic.settings")) {
              if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
            }.buttonStyle(.main)
          } else {
            Button(t("hear.again"), action: again).buttonStyle(.main)
          }
          Button(t("hear.type")) { dismiss() }.buttonStyle(.second)
        }
      }
      .multilineTextAlignment(.center)
      .frame(maxWidth: 480)
      .padding(16)
      .frame(maxWidth: .infinity)
    }
    .background(Theme.background)
    .toolbar { ToolbarItem(placement: .cancellationAction) { Button(t("hear.close")) { dismiss() } } }
    .task(id: attempt) { await listen() }
    .onDisappear { model.stopHearing() }
    .onChange(of: now) {
      switch now {
      case .listening: break
      case .found(let song): AccessibilityNotification.Announcement([t("hear.found"), song.title, song.artist].joined(separator: " ")).post()
      case .failed(let why): AccessibilityNotification.Announcement(t("hear.\(why)")).post()
      }
    }
  }

  private func again() {
    now = .listening
    attempt += 1
  }

  private func listen() async {
    let mine = attempt
    let answer = await model.hear()
    guard mine == attempt, !Task.isCancelled else { return }
    if let song = answer["song"] as? [String: Any] {
      if let found = await model.ask(HeardSong.self, "heard", ["song": song]) { now = .found(found) } else { now = .failed("failed") }
    } else {
      let why = answer["why"] as? String ?? "failed"
      if why != "cancelled" { now = .failed(why) }
    }
  }
}

/// Apple's badge, which goes with every cover: the song in Apple Music.
struct MusicBadge: View {
  let page: String
  var body: some View {
    if let url = URL(string: page), !page.isEmpty {
      Link(destination: url) {
        Image(AppModel.language == "nl" ? "AppleMusicDutch" : "AppleMusicEnglish").resizable().scaledToFit().frame(height: 32)
      }
      .frame(minHeight: 44)
      .accessibilityLabel(t("app.appleMusic"))
    }
  }
}
