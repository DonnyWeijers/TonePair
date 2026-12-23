// What the widgets show, from the real script, and what is left of it later.

import Foundation
import Testing

@testable import TonePairCore
@testable import TonePairWidgetData

@Suite(.serialized) @MainActor
struct WidgetTests {
  private func folder() -> URL { FileManager.default.temporaryDirectory.appendingPathComponent("tonepair-\(UUID().uuidString)") }

  @Test func theScriptFillsTheWidgetsAndTheFileGivesThemBack() async throws {
    var shown: WidgetData?
    var tone: ToneView?
    let engine = Engine(files: try Files(folder: folder()), setup: EngineSetup(version: "2", app: "2", system: "iOS", language: "nl", hears: true, fx100: false))
    engine.ask = { _, _, reply in reply(.success(["status": 200, "text": "{}"])) }
    engine.show = { section, json in
      do {
        if section == "widgets" { shown = try JSONDecoder().decode(WidgetData.self, from: json) }
        if section == "tone" { tone = try JSONDecoder().decode(ToneView?.self, from: json) }
      } catch { Issue.record("\(section): \(error)") }
    }
    _ = try engine.start(source("dist/core.js"))
    #expect(shown == .empty)
    await engine.act("pickExample", ["n": 0])
    let knobs = try #require(shown?.tone?.knobs)
    #expect(knobs.map(\.text) == tone?.core.map(\.text) && knobs.map(\.value) == tone?.core.map(\.value))
    engine.now("save", ["scope": "song"])
    engine.now("newSet", ["name": "Één"])
    let id = try #require(shown?.setlists.first?.id)
    engine.now("addSong", ["id": id, "recent": 0])
    await engine.act("play", ["id": id])
    let data = try #require(shown)
    #expect(data.playing?.n == 1 && data.playing?.next == "" && data.last == id && data.setlists[0].name == "Één")

    let place = folder()
    try FileManager.default.createDirectory(at: place, withIntermediateDirectories: true)
    #expect(WidgetFile.read(place) == nil && WidgetFile.read(nil) == nil)
    let now = Date(timeIntervalSince1970: 1_800_000_000)
    try WidgetFile(written: now, data: data).write(place)
    let file = try #require(WidgetFile.read(place))
    #expect(file.data(at: now) == data)
    // the app may be gone without having said that the setlist ended
    #expect(file.data(at: file.playingEnds) == data.with(playing: nil))
  }

  @Test func aDeletedSetlistGivesWayToTheOnePlayedLast() {
    let sets = ["a", "b"].map { WidgetData.Setlist(id: $0, name: $0, count: "", songs: []) }
    let data = WidgetData(setlists: sets, last: "b", playing: nil, tone: nil)
    #expect(data.setlist("a")?.id == "a")
    #expect(data.setlist("gone")?.id == "b")
    #expect(data.setlist(nil)?.id == "b")
    #expect(WidgetData(setlists: sets, last: "gone", playing: nil, tone: nil).setlist(nil)?.id == "a")
    #expect(WidgetData.empty.setlist("a") == nil)
  }

  @Test func everyLinkComesBackAndNothingElseDoes() throws {
    for link: WidgetLink in [.setlist("a&b=c", song: 2), .setlist("x", song: nil), .start("é 1"), .newSetlist, .playing, .tone, .find] {
      #expect(WidgetLink(link.url) == link)
    }
    for text in ["https://start?id=1", "tonepair://send?id=1", "tonepair://start", "tonepair:"] { #expect(WidgetLink(try #require(URL(string: text))) == nil) }
  }
}
