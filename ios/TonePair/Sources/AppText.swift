// Pure helpers of the app (Foundation only), so ios/Tests can check them anywhere: what the app log may say about a
// MIDI port or a crash, and the one iTunes Search URL the app fetches.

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
