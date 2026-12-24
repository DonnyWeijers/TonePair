// For the screenshots of the checks: a debug build opens one screen with the argument `-screen <name>` (ios/shots.sh).

#if DEBUG
  import SwiftUI
  import TonePairCore

  extension AppModel {
    func openShot() async {
      guard let screen = UserDefaults.standard.string(forKey: "screen") else { return }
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
      case "check", "checknew":
        if screen == "check", let frames = try? JSONSerialization.jsonObject(with: JSONEncoder().encode(AudioInput.example(bright: 0.6))) {
          act("checkFile", ["name": "Riff.wav", "artist": tone?.artist ?? "", "song": tone?.title ?? "", "frames": frames])
        }
        sheet = .match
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
  }
#endif
