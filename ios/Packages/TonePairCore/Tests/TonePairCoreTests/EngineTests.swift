// The real script (dist/core.js, `npm run build:app`) in JavaScriptCore, with the simulated devices of the website's tests.
// JSC_useJIT=0 makes Linux behave like an iPhone, where JavaScriptCore has no JIT outside a browser.

import Foundation
import Testing

@testable import TonePairCore

private let repo = URL(fileURLWithPath: #filePath).deletingLastPathComponent().appendingPathComponent("../../../../..").standardizedFileURL
func source(_ path: String) throws -> String { try String(contentsOf: repo.appendingPathComponent(path), encoding: .utf8) }

@MainActor
private final class App {
  let engine: Engine
  let files: Files
  var views: [String: [String: Any]] = [:]
  var logs: [String] = []
  var asked: [(channel: String, message: [String: Any])] = []
  var answers: (String, [String: Any]) -> Result<Any, Error> = { _, _ in .success(["results": [], "status": 200, "text": "{}"]) }

  init(_ stored: [String: String] = [:], mock: String? = nil, before: String = "", fx100: Bool = false, cloud: SharedStore? = nil) throws {
    files = try Files(folder: FileManager.default.temporaryDirectory.appendingPathComponent("tonepair-\(UUID().uuidString)"))
    for (key, json) in stored { try files.write(key, json) }
    engine = Engine(files: files, setup: EngineSetup(version: "2.0.0", app: "2.0.0", system: "iPhone, iOS 26", language: "en", hears: true, fx100: fx100))
    engine.cloud = cloud
    engine.show = { [unowned self] section, json in views[section] = try? JSONSerialization.jsonObject(with: json) as? [String: Any] }
    engine.log = { [unowned self] in logs.append($0) }
    engine.ask = { [unowned self] channel, message, reply in
      asked.append((channel, message))
      reply(answers(channel, message))
    }
    // a simulated device takes the place of the shims: the engines find it where a browser has the real one
    let boot = try engine.start(source("dist/core.js") + "\n;" + before + "\n;" + (try mock.map { try source("test/mocks/" + $0) } ?? ""))
    #expect(((try JSONSerialization.jsonObject(with: boot)) as? [String: Any])?["texts"] != nil)
  }

  func bar(_ key: String) -> String { views["bar"]?[key] as? String ?? "" }
}

private final class Shared: SharedStore {
  var values: [String: String] = [:]
  var signedIn = false
  func read() -> [String: String] { values }
  func write(_ changes: [String: String?]) { for (key, text) in changes { values[key] = text } }
}

private struct Refused: LocalizedError { var errorDescription: String? { "InvalidStateError: The port is gone." } }

@Suite(.serialized) @MainActor
struct EngineTests {
  @Test func aSongGivesAToneAndAKnobIsKept() async throws {
    let app = try App()
    await app.engine.act("pickExample", ["n": 0])
    let core = try #require(app.views["tone"]?["core"] as? [[String: Any]])
    #expect(core.count == 5)
    app.engine.now("knob", ["key": "gain", "value": 1.5])
    #expect((app.views["tone"]?["core"] as? [[String: Any]])?.first { $0["key"] as? String == "gain" }?["value"] as? Double == 1.5)
    #expect(app.engine.now("save", ["scope": "song"]) != nil)
    #expect(app.files.stored("tones")?.contains("1.5") == true)
  }

  @Test func savedTonesGoToTheStoreOfTheOtherDevicesAndBack() async throws {
    #expect(try App().views["cloud"]?["state"] as? String == "none")
    let shared = Shared()
    shared.values["tone.other"] =
      #"{"at":5,"v":{"name":"Café 🎸","scope":"song","artist":"Band","song":"A","guitar":"hb","device":"kemper","category":"crunch","params":{"gain":5},"at":5}}"#
    let app = try App(cloud: shared)
    #expect(app.views["cloud"]?["state"] as? String == "off")
    app.engine.now("cloud", ["on": true])
    #expect(app.files.stored("tones")?.contains("Café 🎸") == true)
    #expect(app.views["cloud"]?["state"] as? String == "on")
    await app.engine.act("pickExample", ["n": 0])
    app.engine.now("save", ["scope": "song"])
    app.engine.now("cloudChanged")
    #expect(shared.values.keys.filter { $0.hasPrefix("tone.") }.count == 2)
    app.engine.now("remove", ["id": "other"])
    app.engine.now("cloudChanged")
    #expect(shared.values["tone.other"] == nil)
    #expect(shared.values["gone"]?.contains("tone.other") == true)
  }

  @Test func searchGoesThroughTheApp() async throws {
    let app = try App()
    app.answers = { _, message in
      message["op"] as? String == "itunes"
        ? .success(#"{"results":[{"trackName":"Café del Mar","artistName":"Beyoncé 🎸","primaryGenreName":"Rock"}]}"#)
        : .success(["status": 200, "text": "{}"])
    }
    await app.engine.act("search", ["text": "café 🎸"])
    #expect(app.asked.contains { $0.message["term"] as? String == "café 🎸" })
    let shown = String(decoding: try JSONSerialization.data(withJSONObject: app.views["find"] ?? [:]), as: UTF8.self)
    #expect(shown.contains("Beyoncé 🎸"))
  }

  @Test func aSendToTheKemperIsReadBack() async throws {
    let app = try App(["device": #""kemper""#, "rigs": #"[{"perf":0,"slot":1,"name":"Rig P1-1"}]"#], mock: "kemper.js")
    await app.engine.act("connect")
    await app.engine.act("target", ["id": "0:1"])
    await app.engine.act("pickExample", ["n": 0])
    await app.engine.act("send")
    #expect(app.bar("state") == "verified", "\(app.views["bar"] ?? [:]) \(app.logs)")
  }

  @Test func anotherRigThanTheChosenOneGetsNothing() async throws {
    let app = try App(["device": #""kemper""#, "rigs": #"[{"perf":0,"slot":1,"name":"Something else"}]"#], mock: "kemper.js")
    await app.engine.act("connect")
    await app.engine.act("target", ["id": "0:1"])
    await app.engine.act("pickExample", ["n": 0])
    await app.engine.act("send")
    #expect(!["verified", "unconfirmed", "unchecked"].contains(app.bar("state")))
  }

  @Test func aSendToTheFX100ChangesOnlyTheLiveTone() async throws {
    let app = try App(["device": #""fx100""#], mock: "fx100.js", before: "window.__fxcfg = { garbage: false }", fx100: true)
    app.engine.show = { [unowned app] section, json in
      app.views[section] = try? JSONSerialization.jsonObject(with: json) as? [String: Any]
      if section == "bar" { app.logs.append(app.bar("state")) }
    }
    await app.engine.act("pickExample", ["n": 0])
    await app.engine.act("connect")
    #expect(app.views["device"]?["link"] as? String == "ready", "\(app.views["device"] ?? [:])")
    await app.engine.act("send")
    #expect(["verified", "unconfirmed"].contains(app.bar("state")), "\(app.views["bar"] ?? [:]) \(app.logs)")
  }

  @Test func midiGoesOutInOrderAndARefusalStopsTheSend() async throws {
    let app = try App(["device": #""midi""#, "midiCc": #"{"numbers":{"gain":20}}"#])
    let port = ["id": "out-1", "name": "Amp", "manufacturer": ""]
    var refuse = false
    app.answers = { channel, message in
      if channel == "midi", message["op"] as? String == "start" { return .success(["inputs": [], "outputs": [port]]) }
      return refuse && message["op"] as? String == "send" ? .failure(Refused()) : .success(true)
    }
    await app.engine.act("connect")
    await app.engine.act("ccNumber", ["key": "gain", "number": "20"])
    await app.engine.act("ccNumber", ["key": "bass", "number": "21"])
    await app.engine.act("pickExample", ["n": 0])
    await app.engine.act("send")
    let sent = app.asked.filter { $0.channel == "midi" && $0.message["op"] as? String == "send" }.compactMap { $0.message["data"] as? [Int] }
    #expect(sent.map { Array($0.prefix(2)) } == [[0xb0, 20], [0xb0, 21]])
    #expect(app.bar("state") == "unchecked", "\(app.views["bar"] ?? [:])")
    refuse = true
    await app.engine.act("ccTest", ["key": "gain"])
    await app.engine.act("send")
    #expect(app.bar("state") != "unchecked")
  }

  @Test func theFX100LinkPassesBytesBothWaysAndIsMissingInTheStoreApp() async throws {
    let app = try App(["device": #""fx100""#], fx100: true)
    await app.engine.act("pickExample", ["n": 0])
    app.answers = { _, message in message["op"] as? String == "request" ? .failure(Refused()) : .success(true) }
    await app.engine.act("connect")
    #expect(app.asked.contains { $0.channel == "serial" && $0.message["op"] as? String == "request" })
    let store = try App(["device": #""fx100""#])
    await store.engine.act("connect")
    #expect(!store.asked.contains { $0.channel == "serial" })
  }

  @Test func anUnknownActionIsLoggedAndAnswersNothing() async throws {
    let app = try App()
    #expect(await app.engine.act("nothing") == nil)
    #expect(app.logs.contains { $0.contains("Unknown action") })
  }
}
