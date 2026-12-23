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
  /// One entry per song or artist.
  private static let maps: Set = ["songTypes", "songParts", "artists"]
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
      var old: [String: Any] = [:]
      for key in keys {
        guard let text = found[key] as? String else { continue }
        old[key] = parse(text)
        if old[key] == nil { log("Import: \(key) is not readable and stays behind") }
      }
      guard !old.isEmpty else {
        let count = (Int(files.read(done) ?? "") ?? 0) + 1
        try files.write(done, count >= tries ? "true" : String(count))
        return count >= tries
      }
      let renamed = freeIds(&old, files)
      for key in keys {
        guard let value = old[key], let text = found[key] as? String else { continue }
        let new = merge(key, value, renamed ? json(value) ?? text : text, files.read(key))
        try files.write(key, new)
        guard files.stored(key) == new else { throw ScriptError(text: "\(key) was not stored") }
      }
      try files.write(done, "true")
      log("Import: \(old.count) values from 1.x")
      return true
    } catch {
      log("Import: \(error.localizedDescription), the next start tries again")
      return false
    }
  }

  private static func parse(_ text: String) -> Any? {
    try? JSONSerialization.jsonObject(with: Data(text.utf8), options: [.fragmentsAllowed])
  }

  private static func json(_ value: Any) -> String? {
    (try? JSONSerialization.data(withJSONObject: value, options: [.fragmentsAllowed])).map { String(decoding: $0, as: UTF8.self) }
  }

  /// What the app already has (after an import that stopped halfway, or a start without one) goes before the old value: of a
  /// list the items with its ids, of a map its entries, else the whole value.
  private static func merge(_ key: String, _ old: Any, _ text: String, _ mine: String?) -> String {
    guard let mine, let has = parse(mine) else { return text }
    if let has = has as? [String: Any], let old = old as? [String: Any], maps.contains(key) {
      return json(old.merging(has) { $1 }) ?? mine
    }
    guard lists.contains(key), let has = has as? [[String: Any]], let old = old as? [[String: Any]] else { return mine }
    let ids = Set(has.compactMap { $0["id"] as? String })
    let missing = old.filter { ($0["id"] as? String).map { !ids.contains($0) } ?? true }
    return missing.isEmpty ? mine : json(has + missing) ?? mine
  }

  /// The same guitar or amp, apart from its number.
  private static func same(_ a: [String: Any], _ b: [String: Any]) -> Bool {
    NSDictionary(dictionary: a.filter { $0.key != "id" }).isEqual(to: b.filter { $0.key != "id" })
  }

  /// Guitars and amps are numbered (g1, a1), so an old one can have the number of another one the player made in the app
  /// since. The old one gets a free number, also where a tone names it. True when something changed.
  private static func freeIds(_ old: inout [String: Any], _ files: Files) -> Bool {
    var changed = false
    for (list, choice, letter) in [("guitars", "gtr", "g"), ("amps", "amp", "a")] {
      guard let has = files.read(list).flatMap(parse) as? [[String: Any]], var items = old[list] as? [[String: Any]] else { continue }
      var taken = Set((has + items).compactMap { $0["id"] as? String })
      var new: [String: String] = [:]
      for n in items.indices {
        guard let id = items[n]["id"] as? String, let mine = has.first(where: { $0["id"] as? String == id }),
          !same(mine, items[n]),
          // the one an import that stopped halfway gave it, else the first free one
          let free = has.first(where: { same($0, items[n]) })?["id"] as? String ?? (1...).lazy.map({ "\(letter)\($0)" }).first(where: { !taken.contains($0) })
        else { continue }
        taken.insert(free)
        new[id] = free
        items[n]["id"] = free
      }
      guard !new.isEmpty else { continue }
      changed = true
      old[list] = items
      if let id = old[choice] as? String, let to = new[id] { old[choice] = to }
      guard list == "guitars" else { continue }
      for key in ["tones", "toneRefs"] {
        guard let tones = old[key] as? [[String: Any]] else { continue }
        old[key] = tones.map { tone in
          guard let id = tone["guitar"] as? String, let to = new[id] else { return tone }
          return tone.merging(["guitar": to]) { $1 }
        }
      }
      if let artists = old["artists"] as? [String: Any] {
        old["artists"] = Dictionary(artists.map { key, tone in
          let parts = key.components(separatedBy: "|")
          return ((parts.dropLast() + [parts.last.flatMap { new[$0] } ?? parts.last ?? ""]).joined(separator: "|"), tone)
        }, uniquingKeysWith: { $1 })
      }
    }
    return changed
  }
}
