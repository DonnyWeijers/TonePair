// The move from 1.x, where the page kept everything in its local storage. Once, before the first start of 2.0. The web
// storage itself is never changed, so nothing is lost when something here goes wrong: the next start tries again.

import Foundation

public enum WebImport {
  /// Every value of the page that the app keeps. Its language is not one of them: that follows iOS.
  static let keys = [
    "tones", "setlists", "artists", "toneRefs", "recentTracks", "songTypes", "songParts", "gtr", "guitars", "amps", "amp", "device", "rigs",
    "nameMethod", "slots", "ch", "proto", "autoRig", "midiCc", "midiCcOut", "onboarded", "knobHintSeen",
  ]
  /// Lists whose items have an id: what is in both stays once.
  private static let lists: Set = ["tones", "setlists", "guitars", "amps"]
  private static let done = "webImport"
  /// Empty web storage is a new player, or a web view that had nothing ready yet: believed after this many starts.
  private static let tries = 3

  public static func isNeeded(_ files: Files) -> Bool { files.read(done) != "true" }

  /// `storage`: JSON.stringify(localStorage), each value a text. Nil when it could not be read. True when the move is done.
  @discardableResult
  public static func run(_ storage: String?, into files: Files, log: (String) -> Void = { _ in }) -> Bool {
    guard isNeeded(files) else { return true }
    guard let storage, let found = (try? JSONSerialization.jsonObject(with: Data(storage.utf8))) as? [String: Any] else {
      log("Import: the storage of 1.x could not be read, the next start tries again")
      return false
    }
    do {
      let known = keys.compactMap { key in (found[key] as? String).map { (key, $0) } }
      guard !known.isEmpty else {
        let count = (Int(files.read(done) ?? "") ?? 0) + 1
        try files.write(done, count >= tries ? "true" : String(count))
        return count >= tries
      }
      var kept = 0
      for (key, text) in known {
        guard let value = parse(text) else {
          log("Import: \(key) is not readable and stays behind")
          continue
        }
        let new = merge(key, value, text, files.read(key))
        try files.write(key, new)
        guard files.stored(key) == new else { throw ScriptError(text: "\(key) was not stored") }
        kept += 1
      }
      try files.write(done, "true")
      log("Import: \(kept) values from 1.x")
      return true
    } catch {
      log("Import: \(error.localizedDescription), the next start tries again")
      return false
    }
  }

  private static func parse(_ text: String) -> Any? {
    try? JSONSerialization.jsonObject(with: Data(text.utf8), options: [.fragmentsAllowed])
  }

  /// What the app already has (after an import that stopped halfway, or a start without one) goes before the old value.
  private static func merge(_ key: String, _ old: Any, _ text: String, _ mine: String?) -> String {
    guard let mine, let has = parse(mine) else { return text }
    guard lists.contains(key), let has = has as? [[String: Any]], let old = old as? [[String: Any]] else { return mine }
    let ids = Set(has.compactMap { $0["id"] as? String })
    let missing = old.filter { ($0["id"] as? String).map { !ids.contains($0) } ?? true }
    guard !missing.isEmpty, let all = try? JSONSerialization.data(withJSONObject: has + missing) else { return mine }
    return String(decoding: all, as: UTF8.self)
  }
}
