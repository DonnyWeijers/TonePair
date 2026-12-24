// iCloud's key-value store, for "Keep in sync with iCloud". Only passes texts: what goes in it, and what a change does to the
// tones, is decided and tested in the script (src/native/cloud.ts, src/tone/sync.ts).

import SwiftUI
import TonePairCore

@MainActor
final class CloudStore: SharedStore {
  private let store = NSUbiquitousKeyValueStore.default
  private let changed: (String) -> Void

  /// Nil in a build without the iCloud entitlement (ios/icloud.yml).
  static func open(changed: @escaping (String) -> Void) -> SharedStore? {
    #if DEBUG
      if let screen = UserDefaults.standard.string(forKey: "screen") { return screen.hasPrefix("icloud") ? ShotStore(filled: screen == "icloud-join") : nil }
    #endif
    return Bundle.main.object(forInfoDictionaryKey: "TonePairICloud") as? String == "YES" ? CloudStore(changed) : nil
  }

  private init(_ changed: @escaping (String) -> Void) {
    self.changed = changed
    NotificationCenter.default.addObserver(forName: NSUbiquitousKeyValueStore.didChangeExternallyNotification, object: store, queue: .main) { [weak self] note in
      let reason = note.userInfo?[NSUbiquitousKeyValueStoreChangeReasonKey] as? Int
      MainActor.assumeIsolated { self?.changed(Self.why(reason)) }
    }
    store.synchronize()
  }

  private static func why(_ reason: Int?) -> String {
    switch reason {
    case NSUbiquitousKeyValueStoreServerChange: "server"
    case NSUbiquitousKeyValueStoreInitialSyncChange: "initial"
    case NSUbiquitousKeyValueStoreQuotaViolationChange: "quota"
    case NSUbiquitousKeyValueStoreAccountChange: "account"
    default: ""
    }
  }

  func read() -> [String: String] { store.dictionaryRepresentation.compactMapValues { $0 as? String } }

  func write(_ changes: [String: String?]) {
    for (key, text) in changes {
      if let text { store.set(text, forKey: key) } else { store.removeObject(forKey: key) }
    }
    store.synchronize()
  }

  var signedIn: Bool { FileManager.default.ubiquityIdentityToken != nil }
}

/// "Join your tones?", when this device and iCloud both have some.
struct JoinSheet: View {
  @Environment(AppModel.self) private var model
  let join: CloudView.Join

  var body: some View {
    ScrollView {
      VStack(spacing: 16) {
        HStack(alignment: .top, spacing: 8) {
          ForEach(join.counts, id: \.label) { count in
            VStack(spacing: 4) {
              Text("\(count.n)").font(.title(28, .title))
              Text(count.label).font(.footnote).foregroundStyle(Theme.secondary)
            }
            .frame(maxWidth: .infinity)
            .accessibilityElement(children: .combine)
          }
        }
        .multilineTextAlignment(.center)
        .card()
        Text(join.text).font(.subheadline).foregroundStyle(Theme.secondary).frame(maxWidth: .infinity, alignment: .leading)
        Button(t("cloud.join")) { model.act("cloudJoin", ["yes": true]) }.buttonStyle(.main)
        Button(t("cloud.notNow")) { model.act("cloudJoin", ["yes": false]) }.buttonStyle(.second)
      }
      .frame(maxWidth: 520)
      .padding(16)
      .frame(maxWidth: .infinity)
    }
    .background(Theme.background)
    .foregroundStyle(Theme.text)
    .tint(Theme.accentText)
    .navigationTitle(t("cloud.ask"))
    .navigationBarTitleDisplayMode(.inline)
  }
}

/// Shows the question over the main screen, or over the sheet with the switch.
struct Joining: ViewModifier {
  @Environment(AppModel.self) private var model
  let over: Sheet?

  func body(content: Content) -> some View {
    content.sheet(isPresented: Binding { model.cloud?.join != nil && model.sheet == over && !model.playing } set: { if !$0 { model.act("cloudJoin", ["yes": false]) } }) {
      if let join = model.cloud?.join { NavigationStack { JoinSheet(join: join) }.presentationDetents([.medium, .large]) }
    }
  }
}

#if DEBUG
  /// For the screenshots: a store without iCloud, empty or with a tone of another device.
  @MainActor
  private final class ShotStore: SharedStore {
    private var values: [String: String] = [:]
    let signedIn = true
    init(filled: Bool) {
      guard filled else { return }
      for n in 1...3 {
        values["tone.shot\(n)"] =
          #"{"at":1,"v":{"name":"","scope":"song","artist":"The Band","song":"Song \#(n)","guitar":"hb","device":"kemper","category":"crunch","params":{"gain":5},"at":1}}"#
      }
    }
    func read() -> [String: String] { values }
    func write(_ changes: [String: String?]) { for (key, text) in changes { values[key] = text } }
  }
#endif
