// Every view of the real script fits its Swift type, for each device, with tones, setlists and a setlist that plays.

import Foundation
import Testing

@testable import TonePairCore
import TonePairRemote
import TonePairWidgetData

private func read<T: Decodable>(_ type: T.Type, _ json: Data?) throws -> T {
  try JSONDecoder().decode(type, from: #require(json))
}

@Suite(.serialized) @MainActor
struct ViewTests {
  @Test(arguments: ["kemper", "fx100", "helix", "midi", "manual"])
  func everyViewFitsItsType(_ device: String) async throws {
    var last: [String: Data] = [:]
    let folder = FileManager.default.temporaryDirectory.appendingPathComponent("tonepair-\(UUID().uuidString)")
    let engine = Engine(files: try Files(folder: folder), setup: EngineSetup(version: "2", app: "2", system: "iOS", language: "nl", hears: true, fx100: true))
    func fit(_ section: String, _ json: Data) throws {
      let decoder = JSONDecoder()
      switch section {
      case "tone": _ = try decoder.decode(ToneView?.self, from: json)
      case "bar": _ = try decoder.decode(BarView.self, from: json)
      case "device": _ = try decoder.decode(DeviceView.self, from: json)
      case "find": _ = try decoder.decode(FindView.self, from: json)
      case "play": _ = try decoder.decode(PlayView?.self, from: json)
      case "asks": _ = try decoder.decode(AsksView.self, from: json)
      case "check": _ = try decoder.decode(CheckView?.self, from: json)
      case "said": _ = try decoder.decode(Said?.self, from: json)
      case "library": _ = try decoder.decode(LibraryView.self, from: json)
      case "cloud": _ = try decoder.decode(CloudView.self, from: json)
      case "setlists": _ = try decoder.decode([SetlistView].self, from: json)
      case "guitars": _ = try decoder.decode(GuitarsView.self, from: json)
      case "remote": _ = try decoder.decode(RemoteState.Playing?.self, from: json)
      case "widgets": _ = try decoder.decode(WidgetData.self, from: json)
      default: Issue.record("Unknown section \(section)")
      }
    }
    engine.show = { section, json in
      last[section] = json
      do { try fit(section, json) } catch { Issue.record("\(section): \(error)") }
    }
    engine.ask = { _, message, reply in 
      let answer: [String: Any] = message["op"] as? String == "listen" ? ["input": "USB"] : ["status": 200, "text": "{}"]
      reply(.success(answer))
    }
    let boot = try JSONDecoder().decode(Boot.self, from: engine.start(source("dist/core.js")))
    #expect(boot.first && boot.devices.count == 5 && boot.texts["bar.connect"] != nil)
    await engine.act("device", ["id": device])
    if device == "kemper" {
      await engine.act("demo", ["on": true])
      await engine.act("scan", ["from": 1, "to": 1])
      let view = try read(DeviceView.self, last["device"])
      #expect(view.targets.count > 1)
      await engine.act("target", ["id": view.targets[1].id])
    }
    if device == "manual" { await engine.act("addAmp") }
    await engine.act("pickExample", ["n": 0])
    #expect(last["tone"] != nil && last["tone"] != Data("null".utf8))
    await engine.act("send")
    let save = try read(SaveView.self, engine.now("saveView"))
    engine.now("save", ["scope": save.first])
    engine.now("addGuitar", ["base": "hb", "name": "Mine"])
    let tone = try #require(read(LibraryView.self, last["library"]).groups.first?.tones.first)
    let share = try read(ShareView.self, engine.now("share", ["id": tone.id]))
    engine.now("openLink", ["text": share.link])
    #expect(try read(AsksView.self, last["asks"]).link != nil)
    engine.now("newSet", ["name": "Gig", "tone": tone.id])
    let set = try #require(read([SetlistView].self, last["setlists"]).first)
    _ = try read(AddView.self, engine.now("addView", ["id": set.id, "find": ""]))
    await engine.act("checkStart")
    let open = try #require(try read(CheckView?.self, last["check"]))
    let riff = Analyser(rate: 48000).add((0..<240_000).map { Float(sin(Double($0) * 0.02) * 0.2 + sin(Double($0) * 0.11) * 0.05) })
    let kept = riff.map { ["ago": $0.ago, "level": $0.level, "bands": $0.bands, "centroid": $0.centroid, "rms": $0.rms, "peak": $0.peak, "note": NSNull()] as [String: Any] }
    #expect(engine.now("checkFile", ["name": "riff.wav", "artist": open.artist, "song": open.song, "frames": kept]) == Data("true".utf8))
    engine.heard(riff)
    try await Task.sleep(for: .milliseconds(100))
    let check = try #require(try read(CheckView?.self, last["check"]))
    #expect(check.reference && check.meter.percent == 100 && check.meter.matched)
    engine.inputLost("lost")
    try await Task.sleep(for: .milliseconds(50))
    #expect(try read(CheckView?.self, last["check"])?.fail != nil)
    engine.now("checkStop")
    await engine.act("play", ["id": set.id])
    #expect(try read(PlayView?.self, last["play"]) != nil)
    let answer = try #require(await engine.act("shortcut", ["what": "next", "sheet": false]))
    _ = try JSONDecoder().decode(ShortcutAnswer.self, from: answer)
  }
}
