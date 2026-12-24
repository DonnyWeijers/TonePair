// What has no other home: export and import, a problem report, the first two questions again, privacy, licences and the language.

import SwiftUI
import TonePairCore

struct MoreSheet: View {
  @Environment(AppModel.self) private var model
  @State private var importing = false

  var body: some View {
    List {
      if let cloud = model.cloud, cloud.state != "none" {
        Section {
          Toggle(isOn: Binding { cloud.isOn } set: { model.act("cloud", ["on": $0]) }) { label("icloud", t("cloud.title"), cloud.text) }.tint(Theme.verified)
          if let problem = cloud.problem {
            VStack(alignment: .leading, spacing: 12) {
              label("exclamationmark.icloud", problem.title, problem.text)
              if problem.settings {
                Button(t("fail.mic.settings")) {
                  if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
                }.buttonStyle(.second)
              }
            }
          }
        } header: {
          Text(t("app.yourTones"))
        } footer: {
          Text(t("cloud.note")).foregroundStyle(Theme.secondary)
        }
        .listRowBackground(Theme.panel)
      }
      Section {
        row("square.and.arrow.up", t("app.exportAll"), t("app.exportAllText")) { model.act("exportAll") }
        row("doc", t("app.importFile"), "") { importing = true }
      } header: {
        if model.cloud == nil || model.cloud?.state == "none" { Text(t("app.yourTones")) }
      }
      .listRowBackground(Theme.panel)
      Section(t("app.help")) {
        NavigationLink { ProblemSheet(inside: true) } label: { label("flag", t("report.title"), t("app.reportText")) }
        row("guitars", t("app.again"), "") {
          model.sheet = nil
          model.firstRun = true
        }
      }
      .listRowBackground(Theme.panel)
      Section {
        NavigationLink { LongText(title: t("app.privacy"), file: "PRIVACY") } label: { label("hand.raised", t("app.privacy"), t(model.cloud?.isOn == true ? "cloud.privacy" : "app.privacyText")) }
        NavigationLink { LongText(title: t("app.licences"), file: "NOTICE", more: "LICENSE") } label: {
          label("doc.text", t("app.licences"), t("app.licencesText"))
        }
        row("globe", t("app.language"), t("app.languageText")) {
          if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
        }
      } header: {
        Text(t("app.about"))
      } footer: {
        Text("TonePair \(AppModel.version) · \(t("app.independent"))").foregroundStyle(Theme.secondary)
      }
      .listRowBackground(Theme.panel)
    }
    .themedList()
    .navigationTitle("TonePair")
    .navigationBarTitleDisplayMode(.inline)
    .toolbar { DoneButton() }
    .modifier(Importing(on: $importing))
    .modifier(Joining(over: .more))
  }

  private func row(_ symbol: String, _ title: String, _ note: String, _ run: @escaping () -> Void) -> some View {
    Button(action: run) { label(symbol, title, note) }.buttonStyle(.plain)
  }
  private func label(_ symbol: String, _ title: String, _ note: String) -> some View {
    Label {
      VStack(alignment: .leading, spacing: 2) {
        Text(title).font(.body.weight(.semibold)).foregroundStyle(Theme.text)
        if !note.isEmpty { Text(note).font(.subheadline).foregroundStyle(Theme.secondary) }
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      .contentShape(.rect)
    } icon: {
      Image(systemName: symbol).foregroundStyle(Theme.accentText)
    }
  }
}

private struct LongText: View {
  let title: String
  let file: String
  var more: String?
  @State private var text: [String] = []

  var body: some View {
    ScrollView {
      LazyVStack(alignment: .leading, spacing: 12) {
        ForEach(Array(text.enumerated()), id: \.offset) { _, part in Text(part).font(.footnote).textSelection(.enabled) }
      }
      .frame(maxWidth: 720, alignment: .leading)
      .padding(16)
      .frame(maxWidth: .infinity)
    }
    .background(Theme.background)
    .navigationTitle(title)
    .navigationBarTitleDisplayMode(.inline)
    .task {
      text = [file, more].compactMap { $0 }
        .compactMap { Bundle.main.url(forResource: $0, withExtension: $0 == "LICENSE" ? nil : "md") }
        .compactMap { try? String(contentsOf: $0, encoding: .utf8) }
        .flatMap { $0.components(separatedBy: "\n\n") }
    }
  }
}

/// The way to the report from a screen where something can go wrong.
struct ProblemLink: View {
  var body: some View {
    Section { NavigationLink(t("report.title")) { ProblemSheet(inside: true) } }.listRowBackground(Theme.panel)
  }
}

/// The problem report: the player reads the text first and chooses where it goes.
struct ProblemSheet: View {
  @Environment(AppModel.self) private var model
  var inside = false
  @State private var what = ""
  @State private var songs = false
  @State private var text = ""
  @State private var copied = false

  var body: some View {
    List {
      Section { TextField(t("report.what"), text: $what, axis: .vertical).lineLimit(3...8) } footer: { Text(t("report.promise")).foregroundStyle(Theme.secondary) }
        .listRowBackground(Theme.panel)
      Section {
        Toggle(t("report.songs"), isOn: $songs).tint(Theme.verified)
        DisclosureGroup(t("report.contents")) { Text(text).font(.caption.monospaced()).textSelection(.enabled) }
      }
      .listRowBackground(Theme.panel)
      Section {
        ShareLink(item: text) { Text(t("report.share")) }.buttonStyle(.main).listRowInsets(EdgeInsets())
        Button(t(copied ? "report.copied" : "report.copy")) {
          UIPasteboard.general.string = text
          copied = true
        }
        .buttonStyle(.second).listRowInsets(EdgeInsets(top: 8, leading: 0, bottom: 0, trailing: 0))
      }
      .listRowBackground(Color.clear)
      .listRowSeparator(.hidden)
      Section {
        if let issue = URL(string: "https://github.com/DonnyWeijers/TonePair/issues/new") { Link(t("report.github"), destination: issue) }
        if let support = URL(string: "https://github.com/DonnyWeijers/TonePair/blob/main/SUPPORT.md") { Link(t("app.support"), destination: support) }
      } footer: {
        Text(t("app.issuePublic")).foregroundStyle(Theme.secondary)
      }
      .listRowBackground(Theme.panel)
    }
    .themedList()
    .navigationTitle(t("report.title"))
    .navigationBarTitleDisplayMode(.inline)
    .toolbar { if !inside { DoneButton() } }
    .onAppear(perform: make)
    .onChange(of: what) { make() }
    .onChange(of: songs) { make() }
  }

  private func make() {
    copied = false
    text = model.now(String.self, "report", ["what": what, "songs": songs, "lines": reportLines(model.log.lines)]) ?? ""
  }
}
