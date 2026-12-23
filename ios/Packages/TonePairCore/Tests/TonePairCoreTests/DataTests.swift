import Foundation
import Testing

@testable import TonePairCore

private func folder() -> URL { FileManager.default.temporaryDirectory.appendingPathComponent("tonepair-\(UUID().uuidString)") }
private func storage(_ values: [String: String]) -> String {
  String(decoding: try! JSONSerialization.data(withJSONObject: values), as: UTF8.self)
}

@Suite struct DataTests {
  @Test func valuesSurviveARestart() throws {
    let place = folder()
    let files = try Files(folder: place)
    try files.write("gtr", #""strat""#)
    try files.write("ch", "3")
    try files.write("ch", nil)
    let again = try Files(folder: place)
    #expect(again.read("gtr") == #""strat""#)
    #expect(again.read("ch") == nil)
  }

  @Test func theMoveFrom1xCopiesEveryValueOnce() throws {
    let place = folder()
    let files = try Files(folder: place)
    let old = ["tones": #"[{"id":"a","song":"É 🎸"}]"#, "gtr": #""lp""#, "lang": "nl", "rigs": "{broken", "other": "1"]
    #expect(WebImport.run(storage(old), into: files))
    #expect(files.read("tones") == old["tones"])
    #expect(files.read("gtr") == #""lp""#)
    #expect(files.read("lang") == nil && files.read("other") == nil && files.read("rigs") == nil)
    try files.write("tones", "[]")
    let next = try Files(folder: place)
    #expect(!WebImport.isNeeded(next))
    WebImport.run(storage(old), into: next)
    #expect(next.read("tones") == "[]")
  }

  @Test func storageThatCouldNotBeReadIsTriedAgainAndNewWorkIsKept() throws {
    let files = try Files(folder: folder())
    #expect(!WebImport.run(nil, into: files))
    #expect(!WebImport.run("nonsense", into: files))
    try files.write("tones", #"[{"id":"new"},{"id":"both","song":"mine"}]"#)
    try files.write("gtr", #""tele""#)
    #expect(WebImport.run(storage(["tones": #"[{"id":"both","song":"old"},{"id":"old"}]"#, "gtr": #""lp""#]), into: files))
    let tones = try #require(try JSONSerialization.jsonObject(with: Data(files.read("tones")!.utf8)) as? [[String: String]])
    #expect(tones == [["id": "new"], ["id": "both", "song": "mine"], ["id": "old"]])
    #expect(files.read("gtr") == #""tele""#)
  }

  @Test func emptyStorageIsBelievedAfterThreeStarts() throws {
    let files = try Files(folder: folder())
    #expect(!WebImport.run("{}", into: files))
    #expect(!WebImport.run("{}", into: files))
    #expect(WebImport.run("{}", into: files))
    #expect(!WebImport.isNeeded(files))
  }

  @Test func aFailedWriteLeavesTheMoveOpen() throws {
    let place = folder()
    let files = try Files(folder: place)
    try FileManager.default.removeItem(at: place)
    #expect(!WebImport.run(storage(["gtr": #""lp""#]), into: files))
    #expect(WebImport.isNeeded(files))
  }
}
