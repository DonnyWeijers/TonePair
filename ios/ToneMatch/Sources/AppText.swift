// Pure helpers of the app (Foundation only), so ios/Tests can check them anywhere: what the app log may say about a
// MIDI port, the one iTunes Search URL the app fetches for the page, and the page's connection state and actions for
// the native connection screen.

import Foundation

/// A MIDI port in the app log, which people paste into a public bug report. A port name can be set by its owner
/// ("Kemper of <name>", a network session), so it is never copied: only whether it looks like the Kemper.
func logPortName(_ name: String) -> String {
  name.range(of: "kemper|profiler", options: [.regularExpression, .caseInsensitive]) != nil ? "Kemper-poort" : "andere poort"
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
  var target: String
  var targetReady: Bool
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
    let demo = d["demo"] as? [String: Any]
    demoOn = demo?["on"] as? Bool ?? false
    demoAvailable = demo?["available"] as? Bool ?? false
  }

  /// The bar's second line: the rig or tone once it is known, else the status. The page's target text is never
  /// empty ("Geen rig gekozen"), so showing it whenever present would hide a status like "MIDI geweigerd".
  var line: String { targetReady && !target.isEmpty ? target : status }
}

/// An action of the connection screen as a call into the page (window.ToneMatchNative, src/ui/native.ts). The
/// argument is JSON, so no value can break out of the call.
func connectionScript(_ action: [String: Any]) -> String? {
  guard JSONSerialization.isValidJSONObject(action), let d = try? JSONSerialization.data(withJSONObject: action, options: [.sortedKeys]),
    let s = String(data: d, encoding: .utf8)
  else { return nil }
  return "window.ToneMatchNative && window.ToneMatchNative.connection(\(s))"
}
