// Pure helpers of the app (Foundation only), so ios/Tests can check them anywhere: what the app log may say about a
// MIDI port, the one iTunes Search URL the app fetches for the page, and the page's connection state and actions for
// the native connection screen.

import Foundation

/// A MIDI port in the app log, which people paste into a public bug report. A port name can be set by its owner
/// ("Kemper of <name>", a network session), so it is never copied: only whether it looks like the Kemper.
func logPortName(_ name: String) -> String {
  name.range(of: "kemper|profiler", options: [.regularExpression, .caseInsensitive]) != nil ? "Kemper-poort" : "andere poort"
}

/// A crash of an earlier run in one line of the app log (CrashLog.swift): versions, numbers and the reason iOS gives.
func crashLine(day: String, version: String, build: String, system: String, exception: Int?, signal: Int?, reason: String?) -> String {
  let facts = [
    exception.map { "exception \($0)" }, signal.map { "signaal \($0)" }, reason.flatMap { $0.isEmpty ? nil : String($0.prefix(200)) },
  ].compactMap { $0 }
  return "Eerdere crash (gemeld \(day)): versie \(version) (\(build)), \(system)" + (facts.isEmpty ? "" : ": " + facts.joined(separator: ", "))
}

/// The app log as a problem report shows it: without the raw bytes of the FX100 link ("→ …" and "← …"), which can hold names.
func reportLines(_ lines: [String]) -> [String] {
  lines.filter { !$0.contains("  → ") && !$0.contains("  ← ") }
}

/// Only letters, digits and -._~ stay as they are: a "+" in the term must reach iTunes as %2B, not as a space.
private let unreserved = CharacterSet(charactersIn: "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-._~")

/// iTunes Search for a term, like the page's JSONP request (encodeURIComponent) but without a callback.
func itunesSearchURL(term: String) -> URL? {
  guard term.count <= 200, let q = term.addingPercentEncoding(withAllowedCharacters: unreserved) else { return nil }
  return URL(string: "https://itunes.apple.com/search?entity=song&limit=8&term=" + q)
}

/// The page's connection state (src/ui/native.ts ConnectionState), as the native connection screen shows it.
struct PageConnection: Equatable {
  struct Device: Equatable, Identifiable {
    let id: String
    let name: String
  }
  /// A numbered step to connect, in the page's language.
  struct Step: Equatable {
    let title: String
    let body: String
  }
  /// A rig to choose.
  struct Target: Equatable, Identifiable {
    let id: String
    let label: String
  }
  /// How far the connection is (src/devices/device.ts Link).
  enum Link: String {
    case none, off, target, ready
  }
  enum Kind: String {
    case ok, err
    case neutral = ""
  }
  var device: String
  var devices: [Device]
  var status: String
  var kind: Kind
  /// The page's connect button text while it can be pressed.
  var connect: String?
  var link: Link
  var steps: [Step]
  /// What to check when the device does not show up.
  var help: [String]
  var target: String
  var targetReady: Bool
  /// Rigs to choose from; empty when the device has none.
  var targets: [Target]
  /// The chosen rig, "" while none is.
  var targetId: String
  /// A send, scan or read runs: the page refuses a change now.
  var busy: Bool
  /// The page has more settings for this device (rig tools, Advanced).
  var more: Bool
  var demoOn: Bool
  var demoAvailable: Bool

  /// nil when the message is not a state the page sends. Texts are cut to a sane length.
  init?(_ any: Any?) {
    guard let d = any as? [String: Any], let device = d["device"] as? String, let status = d["status"] as? String,
      let list = d["devices"] as? [[String: Any]]
    else { return nil }
    self.device = device
    devices = list.compactMap { x in
      guard let id = x["id"] as? String, let name = x["name"] as? String else { return nil }
      return Device(id: id, name: String(name.prefix(100)))
    }
    self.status = String(status.prefix(1000))
    kind = Kind(rawValue: d["kind"] as? String ?? "") ?? .neutral
    connect = (d["connect"] as? String).map { String($0.prefix(100)) }
    target = String((d["target"] as? String ?? "").prefix(200))
    targetReady = d["targetReady"] as? Bool ?? false
    link = Link(rawValue: d["link"] as? String ?? "") ?? Link.none
    steps = (d["steps"] as? [[String: Any]] ?? []).prefix(10).compactMap { x in
      guard let title = x["title"] as? String else { return nil }
      return Step(title: String(title.prefix(200)), body: String((x["body"] as? String ?? "").prefix(500)))
    }
    help = (d["help"] as? [String] ?? []).prefix(10).map { String($0.prefix(500)) }
    let rigs = (d["targets"] as? [[String: Any]] ?? []).compactMap { x -> Target? in
      guard let id = x["id"] as? String, !id.isEmpty, let label = x["label"] as? String else { return nil }
      return Target(id: id, label: String(label.prefix(200)))
    }
    let chosen = d["targetId"] as? String ?? ""
    targets = rigs
    targetId = rigs.contains { $0.id == chosen } ? chosen : ""
    busy = d["busy"] as? Bool ?? false
    more = d["more"] as? Bool ?? false
    let demo = d["demo"] as? [String: Any]
    demoOn = demo?["on"] as? Bool ?? false
    demoAvailable = demo?["available"] as? Bool ?? false
  }

  /// The bar's second line: the rig or tone the page will send to, else the status. The page's target text is never
  /// empty ("Geen rig gekozen"), so showing it whenever present would hide a status like "MIDI geweigerd".
  var line: String { (targetReady || settled) && !target.isEmpty ? target : status }
  /// Connected, a rig or tone chosen and nothing wrong. The page's status line then still asks to choose a rig.
  var settled: Bool { link == .ready && kind == .ok }

  /// The step that is asked for now; the ones before it are done, and steps.count means all are. As on the web
  /// (src/ui/chip.ts): only the last step, the rig, is left once the device is connected.
  var stepNow: Int {
    switch link {
    case .ready: return steps.count
    case .target: return max(steps.count - 1, 0)
    case .none, .off: return 0
    }
  }
  var showsSteps: Bool { link != .none && stepNow < steps.count }
  var showsHelp: Bool { link != .none && !help.isEmpty }
  /// The demo is a way in, so it is offered until a device is connected, and always while it is on.
  var showsDemo: Bool { device == "kemper" && (demoOn || link == .none || link == .off) }
}

/// An action of the connection screen as a call into the page (window.ToneMatchNative, src/ui/native.ts). The
/// argument is JSON, so no value can break out of the call.
func connectionScript(_ action: [String: Any]) -> String? {
  guard JSONSerialization.isValidJSONObject(action), let d = try? JSONSerialization.data(withJSONObject: action, options: [.sortedKeys]),
    let s = String(data: d, encoding: .utf8)
  else { return nil }
  return "window.ToneMatchNative && window.ToneMatchNative.connection(\(s))"
}
