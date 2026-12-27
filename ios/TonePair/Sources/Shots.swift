// For the screenshots of the checks: a debug build opens one screen with the argument `-screen <name>` (ios/shots.sh). With
// `-store YES` it does that for the App Store (ios/store-shots.sh): the demo Stage, and made-up songs in place of the search.

#if DEBUG
  import SwiftUI
  import TonePairCore

  extension AppModel {
    func openShot() async {
      guard let screen = UserDefaults.standard.string(forKey: "screen") else { return }
      if StoreShots.on { return await openStoreShot(screen) }
      if screen == "kept" {  // after an update over 1.x: only looks
        tab = .tones
        return
      }
      firstRun = screen == "first"
      if screen == "hear" { return openHearing() }
      if screen.hasPrefix("widgets") { return await fillWidgets() }
      if ["first", "find", "music"].contains(screen) { return }
      if ["connected", "send", "sent"].contains(screen) {
        _ = await ask(Bool.self, "demo", ["on": true])
        _ = await ask(Bool.self, "scan", ["from": 1, "to": 1])
        if let rig = device?.targets.dropFirst().first { act("target", ["id": rig.id]) }
      }
      _ = await ask(Bool.self, "pickExample", ["n": 0])
      switch screen {
      case "tone", "send": showTone(in: .find)
      case "sent":
        showTone(in: .find)
        act("send")
      case "device", "connected": sheet = .device
      case "guitar": sheet = .guitar
      case "save":
        showTone(in: .find)
        sheet = .save
      case "more": sheet = .more
      case "icloud", "icloud-join":
        if library?.count == 0 { act("save", ["scope": "song"]) }
        sheet = .more
        try? await Task.sleep(for: .seconds(1))
        act("cloud", ["on": false])  // it can still be on from the shot before
        act("cloud", ["on": true])
      case "tones", "setlist", "play":
        if setlists.isEmpty {
          act("save", ["scope": "song"])
          _ = await ask(Bool.self, "pickExample", ["n": 1])
          act("save", ["scope": "song"])
          for tone in library?.groups.flatMap(\.tones) ?? [] {
            if let set = setlists.first { act("addSong", ["id": set.id, "tone": tone.id]) } else { act("newSet", ["name": "Gig", "tone": tone.id]) }
          }
        }
        tab = screen == "tones" ? .tones : .setlists
        guard let set = setlists.first, screen != "tones" else { return }
        if screen == "play" { startPlaying(set.id) } else { paths[.setlists] = [.setlist(set.id)] }
      case "check", "checknew", "checkgraph":
        if screen == "check", let frames = try? JSONSerialization.jsonObject(with: JSONEncoder().encode(AudioInput.example(bright: 0.6))) {
          act("checkFile", ["name": "Riff.wav", "artist": tone?.artist ?? "", "song": tone?.title ?? "", "frames": frames])
        }
        sheet = .match
        guard screen == "checkgraph" else { return }
        graph.open = true
        for _ in 0..<2 {
          try? await Task.sleep(for: .seconds(3.5))
          graph.snapshot()
        }
      case "problem": sheet = .problem
      default: break
      }
    }

    /// Seven songs in a setlist and a tone with a turned knob; `widgets-play` also plays, at the third song.
    private func fillWidgets() async {
      let screen = UserDefaults.standard.string(forKey: "screen")
      let name = Self.language == "nl" ? "Repetitie vrijdag" : "Friday rehearsal"
      if setlists.first?.name != name {
        for old in setlists { act("removeSet", ["id": old.id]) }
        act("newSet", ["name": name])
        guard let set = setlists.first else { return }
        for n in 0..<7 {
          _ = await ask(Bool.self, "pickExample", ["n": n % max(1, find?.examples.count ?? 1)])
          act("addSong", ["id": set.id, "recent": 0])
        }
        act("knob", ["key": "gain", "value": 1.4])
      }
      gallery = screen == "widgets" || screen == "widgets-more" // else only filled
      guard screen == "widgets-play", let set = setlists.first else { return }
      startPlaying(set.id)
      try? await Task.sleep(for: .milliseconds(500))
      act("playJump", ["n": min(2, set.songs.count - 1)])
    }

    /// The first song on the card and sent to the demo Stage, or all of them saved and in a setlist.
    private func openStoreShot(_ screen: String) async {
      firstRun = false
      _ = await ask(Bool.self, "demo", ["on": true])
      _ = await ask(Bool.self, "scan", ["from": 1, "to": 1])
      if let rig = device?.targets.first(where: { $0.id == "0:3" }) { act("target", ["id": rig.id]) }
      if screen == "find" {
        query = StoreShots.term
        return
      }
      if screen == "tones" || screen == "play" {
        if library?.count == 0 { await fillStore() }
        guard screen == "play", let set = setlists.first else { return tab = .tones }
        tab = .setlists
        startPlaying(set.id)
        try? await Task.sleep(for: .milliseconds(500))
        _ = await ask(Bool.self, "playSend")
        act("playStep", ["by": 1])
        _ = await ask(Bool.self, "playSend")
        return
      }
      await pickStoreSong(0)
      showTone(in: .find)
      if screen == "sent" { act("send") }
      if screen == "check" {
        if let frames = try? JSONSerialization.jsonObject(with: JSONEncoder().encode(AudioInput.example(bright: 0.86))) {
          act("checkFile", ["name": "Riff.wav", "artist": tone?.artist ?? "", "song": tone?.title ?? "", "frames": frames])
        }
        sheet = .match
      }
    }

    private func pickStoreSong(_ n: Int) async {
      _ = await ask(Bool.self, "search", ["text": StoreShots.term])
      _ = await ask(Bool.self, "pick", ["n": n])
    }

    private func fillStore() async {
      act("newSet", ["name": Self.language == "nl" ? "Repetitie vrijdag" : "Friday rehearsal"])
      guard let set = setlists.first else { return }
      for n in StoreShots.songs.indices {
        await pickStoreSong(n)
        act("save", ["scope": "song"])
        act("addSong", ["id": set.id, "recent": 0])
      }
    }
  }

  /// What the song search answers in the pictures for the App Store: songs and artists that do not exist, so no names or covers of
  /// others are in them (guideline 2.3.7). iTunes Search had none of these artists on 2026-12-24.
  enum StoreShots {
    static let on = UserDefaults.standard.bool(forKey: "store")
    static let term = "Midnight"
    static let songs = [
      ("Midnight Ferry", "The Tuesday Kettles", "Blues Rock", 2019),
      ("Midnight at the Mill", "Copper Dormouse", "Blues", 2014),
      ("After Midnight Rain", "Marlow Tandem", "Indie Pop", 2021),
      ("Midnight Engine", "Anvil Orchard", "Metal", 2016),
      ("Half Past Midnight", "Anvil Orchard", "Hard Rock", 2011),
    ]

    /// A text or a view without the name Kemper: the owner wants no brand of others in these pictures (2026-12-24). Ids are in lower case, so
    /// they stay.
    static func unbranded(_ text: String) -> String {
      [(" · Kemper", ""), ("(Kemper) ", ""), ("Kemper", "amp")].reduce(text) { $0.replacingOccurrences(of: $1.0, with: $1.1) }
    }

    /// In place of the network; nil outside these pictures.
    static func answer(_ url: URL) -> String? {
      guard on else { return nil }
      guard url.host() == "itunes.apple.com" else { return #"{"artists":[{"tags":[]}]}"# }
      let results = songs.map { ["trackName": $0.0, "artistName": $0.1, "primaryGenreName": $0.2, "releaseDate": "\($0.3)-01-01"] }
      return (try? JSONSerialization.data(withJSONObject: ["results": results])).map { String(decoding: $0, as: UTF8.self) }
    }
  }
#endif
