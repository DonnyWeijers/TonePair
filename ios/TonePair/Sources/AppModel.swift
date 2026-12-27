// The app's state: the views of the script, what is open, and the way to do something. Screens read it and call `act`.

import SwiftUI
import TonePairCore
import TonePairRemote
import TonePairWidgetData

enum Place: String, Hashable, CaseIterable { case find, tones, setlists }
enum Route: Hashable {
  case tone
  case setlist(String)
}
struct SongPlace: Equatable {
  let setlist: String
  let song: Int
}
enum Sheet: String, Identifiable {
  case device, guitar, save, report, more, hear, problem, match
  var id: String { rawValue }
}

/// A text of src/i18n/ in the app's language, filled in.
@MainActor private var texts: [String: String] = [:]
@MainActor func t(_ key: String, _ values: [String: Any] = [:]) -> String {
  var text = texts[key] ?? key
  for (name, value) in values { text = text.replacingOccurrences(of: "{\(name)}", with: "\(value)") }
  return text
}

@Observable @MainActor
final class AppModel {
  enum Phase: Equatable {
    case starting, ready
    case failed(String)
  }

  private(set) var phase = Phase.starting
  private(set) var devices: [Boot.Device] = []
  private(set) var tone: ToneView?
  private(set) var bar: BarView?
  private(set) var device: DeviceView?
  private(set) var find: FindView?
  private(set) var play: PlayView?
  private(set) var library: LibraryView?
  private(set) var setlists: [SetlistView] = []
  private(set) var guitars: GuitarsView?
  private(set) var asks: AsksView?
  private(set) var check: CheckView?
  private(set) var cloud: CloudView?
  private(set) var said: Said?
  @ObservationIgnored private(set) var widgetData = WidgetData.empty

  var firstRun = false
  var playing = false
  var tab = Place.find
  var paths: [Place: [Route]] = [:]
  var sheet: Sheet?
  /// What is typed in the search field.
  var query = ""
  /// Values could not be stored.
  var storageFailed = false
  /// From a widget: the song to scroll to in the setlist that opens, and the question for a new setlist's name.
  var songToShow: SongPlace?
  @ObservationIgnored var clearing = false
  var makingSetlist = false
  /// What a widget asked for while the app was starting.
  @ObservationIgnored var arrived: ((AppModel) -> Void)?
  #if DEBUG
    var gallery = false
  #endif
  @ObservationIgnored let log = AppLog()
  @ObservationIgnored let covers = Covers()
  @ObservationIgnored let graph = GraphModel()
  @ObservationIgnored private var engine: Engine?
  @ObservationIgnored private var bridge: Bridge?
  @ObservationIgnored private var crashes: CrashLog?
  @ObservationIgnored private lazy var widgets = WidgetFeed(log: log)
  @ObservationIgnored private var clock: Timer?

  /// Something lies over the screen, so its keys must not work.
  var covered: Bool { sheet != nil || playing || firstRun }
  /// Everything that changes the tone waits while a send runs.
  var locked: Bool { bar?.op == "wait" || device?.busy == true }

  static let language = Bundle.main.preferredLocalizations.first?.hasPrefix("nl") == true ? "nl" : "en"
  static let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "?"

  // MARK: start

  func start() async {
    guard engine == nil else { return }
    crashes = CrashLog(log: log)
    do {
      let folder = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
        .appendingPathComponent("TonePair")
      let files = try Files(folder: folder)
      if WebImport.isNeeded(files) {
        let old = await WebStorageReader.read()
        WebImport.run(old, into: files) { log.add($0) }
      }
      guard let url = Bundle.main.url(forResource: "core", withExtension: "js") else { throw CocoaError(.fileNoSuchFile) }
      #if FX100
        let fx100 = true
      #else
        let fx100 = false
      #endif
      let system = UIDevice.current
      let engine = Engine(
        files: files,
        setup: EngineSetup(
          version: Self.version, app: Self.version, system: "\(system.model), \(system.systemName) \(system.systemVersion)",
          language: Self.language, hears: true, fx100: fx100))
      engine.show = { [weak self] section, json in self?.show(section, json) }
      engine.log = { [weak self] in self?.log.add($0) }
      engine.notStored = { [weak self] _, _ in self?.storageFailed = true }
      engine.cloud = CloudStore.open { [weak self] why in self?.act("cloudChanged", ["why": why]) }
      let bridge = Bridge(engine: engine, log: log)
      let boot = try JSONDecoder().decode(Boot.self, from: engine.start(String(contentsOf: url, encoding: .utf8)))
      texts = boot.texts
      #if DEBUG
        if StoreShots.on { texts = texts.mapValues(StoreShots.unbranded) }
      #endif
      devices = boot.devices
      firstRun = boot.first
      bridge.onCurve = { [weak self] in self?.graph.heard($0) }
      self.bridge = bridge
      self.engine = engine
      let clock = Timer(timeInterval: 1, repeats: true) { [weak self] _ in
        MainActor.assumeIsolated { self?.engine?.tick() }
      }
      RunLoop.main.add(clock, forMode: .common) // .common: a scroll of the player does not stop it
      self.clock = clock
      ShortcutRunner.shared.model = self
      phase = .ready
      arrived?(self)
      arrived = nil
      #if DEBUG
        await openShot()
      #endif
    } catch {
      log.add("Start: \(error)")
      phase = .failed(error.localizedDescription)
    }
  }

  private func show(_ section: String, _ json: Data) {
    #if DEBUG
      let json = StoreShots.on ? Data(StoreShots.unbranded(String(decoding: json, as: UTF8.self)).utf8) : json
    #endif
    let decoder = JSONDecoder()
    do {
      switch section {
      case "tone": tone = try decoder.decode(ToneView?.self, from: json)
      case "bar":
        let before = bar?.state
        bar = try decoder.decode(BarView.self, from: json)
        if let before, let bar, before != bar.state {
          Haptics.sent(bar.state)
          // the end of a send, for who can't see it
          let said = [bar.chip?.text ?? bar.status.text, bar.lost].filter { !$0.isEmpty }.joined(separator: " ")
          if ["verified", "unconfirmed", "unchecked", "lost", "stopped"].contains(bar.state), !said.isEmpty {
            AccessibilityNotification.Announcement(said).post()
          }
        }
      case "device": device = try decoder.decode(DeviceView.self, from: json)
      case "find": find = try decoder.decode(FindView.self, from: json)
      case "play":
        play = try decoder.decode(PlayView?.self, from: json)
        UIApplication.shared.isIdleTimerDisabled = check != nil || play != nil
        if play == nil { playing = false }
      case "remote": WatchRemote.shared.show(try decoder.decode(RemoteState.Playing?.self, from: json))
      case "asks": asks = try decoder.decode(AsksView.self, from: json)
      case "check":
        check = try decoder.decode(CheckView?.self, from: json)
        UIApplication.shared.isIdleTimerDisabled = check != nil || play != nil
      case "cloud": cloud = try decoder.decode(CloudView.self, from: json)
      case "said": said = try decoder.decode(Said?.self, from: json)
      case "library": library = try decoder.decode(LibraryView.self, from: json)
      case "setlists": setlists = try decoder.decode([SetlistView].self, from: json)
      case "widgets":
        widgetData = try decoder.decode(WidgetData.self, from: json)
        widgets.show(widgetData)
      case "guitars": guitars = try decoder.decode(GuitarsView.self, from: json)
      default: log.add("Unknown view: \(section)")
      }
    } catch {
      log.add("View \(section): \(error)")
    }
  }

  // MARK: actions

  /// Starts an action whose result shows in the views.
  func act(_ name: String, _ arguments: [String: Any] = [:]) { engine?.now(name, arguments) }

  /// An action with an answer.
  func ask<T: Decodable>(_ type: T.Type, _ name: String, _ arguments: [String: Any] = [:]) async -> T? {
    guard let data = await engine?.act(name, arguments) else { return nil }
    do { return try JSONDecoder().decode(type, from: data) } catch {
      log.add("Answer to \(name): \(error)")
      return nil
    }
  }

  /// An answer that is there at once.
  func now<T: Decodable>(_ type: T.Type, _ name: String, _ arguments: [String: Any] = [:]) -> T? {
    engine?.now(name, arguments).flatMap { try? JSONDecoder().decode(type, from: $0) }
  }

  func path(_ tab: Place) -> Binding<[Route]> {
    Binding { self.paths[tab] ?? [] } set: { self.paths[tab] = $0 }
  }

  /// Opens a song or a tone and shows it when it is on the card.
  func open(_ name: String, _ arguments: [String: Any], in tab: Place) {
    Task {
      guard await ask(Bool.self, name, arguments) == true else { return }
      showTone(in: tab)
    }
  }

  func showTone(in tab: Place) {
    self.tab = tab
    if paths[tab]?.last != .tone { paths[tab, default: []].append(.tone) }
  }

  /// The main button of the bar.
  func main() {
    switch bar?.op {
    case "connect", "target":
      sheet = .device
    case "send": act("send")
    case "check": sheet = .match
    default: break
    }
  }

  func startPlaying(_ id: String) {
    Task {
      _ = await engine?.act("play", ["id": id])
      playing = play != nil
    }
  }

  /// A recording of the tone the player wants, as what the tone is compared with.
  func useRecording(_ url: URL) async {
    guard let check else { return }
    let frames = await Task.detached { await AudioInput.frames(of: url) }.value
    let list = frames.flatMap { try? JSONEncoder().encode($0) }.flatMap { try? JSONSerialization.jsonObject(with: $0) }
    act("checkFile", ["name": url.lastPathComponent, "artist": check.artist, "song": check.song, "frames": list ?? NSNull()])
  }

  func hear() async -> [String: Any] { await bridge?.hear() ?? ["why": "failed"] }
  func stopHearing() { bridge?.stopHearing() }
}
