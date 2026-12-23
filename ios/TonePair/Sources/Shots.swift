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
      if screen == "first" || screen == "find" { return }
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
      case "tones", "setlist", "play":
        if library?.count == 0 {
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
  }
#endif
