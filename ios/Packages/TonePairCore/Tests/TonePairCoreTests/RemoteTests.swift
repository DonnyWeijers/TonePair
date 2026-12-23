// The Watch's remote: a press does what the Watch showed, at once, or nothing at all.

import Foundation
import Testing

@testable import TonePairCore
@testable import TonePairRemote

/// A Watch and an iPhone, with a link that can break, hold messages back, or lose an answer.
@MainActor
private final class Pair {
  /// `lost`: the iPhone gets the message and its answer does not arrive.
  /// `cut`: that too, and the Watch is out of reach then.
  enum Link { case works, noAnswer, held, lost, cut }
  var link = Link.works
  var time = Date(timeIntervalSince1970: 1_800_000_000.25)
  var done: [RemoteRequest] = []
  var felt: [Remote.Feel] = []
  var held: [Data] = []
  var asked = 0
  /// What the iPhone does with a press; it can change what plays.
  var act: (RemoteRequest) -> (ok: Bool, text: String) = { _ in (true, "") }
  private(set) var host: RemoteHost!
  private(set) var watch: Remote!

  init(patience: TimeInterval = 0.05, rest: TimeInterval = 0, pause: TimeInterval = 60) {
    restart()
    watch = Remote(patience: patience, rest: rest, pause: pause, now: { self.time }) { data in
      self.asked += 1
      switch self.link {
      case .works: return self.host.answer(data)
      case .noAnswer: return nil
      case .lost, .cut:
        _ = self.host.answer(data)
        if self.link == .cut { await self.watch.setReachable(false) }
        self.link = .works
        return nil
      case .held:
        self.held.append(data)
        try? await Task.sleep(for: .seconds(1))
        return nil
      }
    } feel: { self.felt.append($0) }
  }

  /// The iPhone app starts (again).
  func restart() {
    host = RemoteHost(now: { self.time }) { request in
      self.done.append(request)
      return self.act(request)
    }
  }

  func tell(_ playing: RemoteState.Playing?) { if let data = host.change(playing: playing) { watch.receive(data) } }
  func start(_ playing: RemoteState.Playing? = song(0)) async {
    _ = host.change(open: true)
    _ = host.change(playing: playing)
    await watch.setReachable(true)
  }
}

private func song(
  _ at: Int, busy: Bool = false, auto: Bool = false, result: String = "", link: String = "ready", ended: Int = 0, title: String? = nil, note: String = ""
) -> RemoteState.Playing {
  RemoteState.Playing(
    id: "gig", name: "Gig", at: at, songs: ["One", "Two", "Three"], position: "\(at + 1) of 3", title: title ?? ["One", "Two", "Three"][at], type: "Clean", link: link, auto: auto,
    busy: busy, can: link == "ready" && !busy && !auto, result: .init(kind: result, text: result), ended: ended, note: note)
}

@Suite(.serialized) @MainActor
struct RemoteTests {
  @Test func aPressMadeOutOfReachIsNeverDoneLater() async {
    let pair = Pair()
    await pair.start()
    #expect(pair.watch.screen == .playing(song(0)))
    await pair.watch.setReachable(false)
    let asked = pair.asked
    for what: RemoteRequest.What in [.next, .send, .previous] {
      #expect(!pair.watch.can(what))
      await pair.watch.press(what)
    }
    #expect(pair.asked == asked && pair.watch.screen == .outOfReach && pair.felt.isEmpty)
    await pair.watch.setReachable(true)
    try? await Task.sleep(for: .milliseconds(150))
    #expect(pair.done.isEmpty && pair.asked == asked + 1) // only the question how things are
  }

  @Test func aPressThatIOSHeldBackIsNotDoneWhenItArrives() async throws {
    let pair = Pair()
    await pair.start()
    pair.link = .held
    await pair.watch.press(.send)
    #expect(pair.watch.refused == "" && !pair.watch.pressing)
    #expect(pair.felt == [.press, .failure])
    let late = try #require(pair.held.first)
    pair.time += RemoteRequest.goodFor + 0.1
    let answer = try JSONDecoder().decode(RemoteAnswer.self, from: #require(pair.host.answer(late)))
    #expect(!answer.ok && pair.done.isEmpty)
    // the Watch gives up only when the iPhone would refuse it too
    #expect(Remote(ask: { _ in nil }, feel: { _ in }).patience > RemoteRequest.goodFor)
  }

  @Test func aPressWithoutAnAnswerIsNotTriedAgain() async {
    let pair = Pair()
    await pair.start()
    pair.link = .noAnswer
    await pair.watch.press(.next)
    pair.link = .works
    await pair.watch.look()
    try? await Task.sleep(for: .milliseconds(150))
    #expect(pair.done.isEmpty && pair.watch.refused == "")
  }

  @Test func inTheBackgroundTheIPhoneTakesNoPress() async throws {
    let pair = Pair()
    await pair.start()
    let press = try JSONEncoder().encode(RemoteRequest(.send, of: song(0), pressed: pair.time))
    let closed = try #require(pair.host.change(open: false))
    _ = pair.host.answer(press)
    #expect(pair.done.isEmpty)
    pair.watch.receive(closed)
    #expect(pair.watch.screen == .closed && !pair.watch.can(.next) && !pair.watch.can(.send))
  }

  @Test func oneAfterTheOther() async {
    let pair = Pair(patience: 5)
    await pair.start()
    pair.act = { request in
      _ = pair.host.change(playing: song(request.at + 1))
      return (true, "")
    }
    async let first: Void = pair.watch.press(.next)
    async let second: Void = pair.watch.press(.next)
    _ = await (first, second)
    #expect(pair.done.map(\.at) == [0] && pair.watch.screen == .playing(song(1)))
    await pair.watch.press(.next)
    #expect(!pair.watch.can(.next) && pair.watch.can(.previous))
    await pair.watch.press(.next)
    #expect(pair.done.map(\.at) == [0, 1])
  }

  @Test func theWristFeelsHowASendEnds() async {
    let pair = Pair()
    await pair.start()
    pair.act = { _ in
      _ = pair.host.change(playing: song(0, busy: true))
      return (true, "")
    }
    await pair.watch.press(.send)
    #expect(!pair.watch.can(.send) && !pair.watch.can(.next))
    pair.tell(song(0, result: "ok", ended: 1))
    #expect(pair.felt == [.press, .success])
    pair.tell(song(1, busy: true, ended: 1))
    pair.tell(song(1, result: "err", ended: 2))
    #expect(pair.felt == [.press, .success, .failure])
    pair.tell(song(2, ended: 2)) // a look at the next song is not a result
    #expect(pair.felt.count == 3)
  }

  @Test func aRefusalSaysWhyAndGoesAwayWithTheNextSong() async {
    let pair = Pair()
    await pair.start()
    pair.act = { _ in (false, "Busy") }
    await pair.watch.press(.next)
    #expect(pair.watch.refused == "Busy" && pair.watch.screen == .playing(song(0)))
    pair.tell(song(1))
    #expect(pair.watch.refused == nil)
  }

  @Test func onlyTheNewestStateCounts() throws {
    let pair = Pair()
    let old = try #require(pair.host.change(open: true))
    let new = try #require(pair.host.change(playing: song(1)))
    pair.watch.receive(new)
    pair.watch.receive(old)
    #expect(pair.watch.state?.playing == song(1))
    #expect(pair.host.change(playing: song(1)) == nil) // nothing changed: nothing to tell
    #expect(pair.host.answer(Data("{}".utf8)) == nil)
  }

  @Test func anotherRunOfTheIPhoneAppCountsWhenItAnswersWhateverItsClockSays() async throws {
    let pair = Pair()
    await pair.start()
    let old = try #require(pair.host.message())
    pair.time -= 600 // the clock was set back, and the app started again
    pair.restart()
    _ = pair.host.change(open: true)
    let first = try #require(pair.host.change(playing: song(2)))
    pair.watch.receive(first)
    try? await Task.sleep(for: .milliseconds(100))
    #expect(pair.watch.screen == .playing(song(2)))
    pair.watch.receive(old)
    try? await Task.sleep(for: .milliseconds(100))
    #expect(pair.watch.screen == .playing(song(2)))
  }

  @Test func aPressSaysWhatTheWatchShowed() async {
    let pair = Pair()
    await pair.start(song(1, auto: true))
    await pair.watch.press(.next)
    #expect(pair.done.map(\.title) == ["Two"] && pair.done.map(\.auto) == [true])
  }

  @Test func theSecondTapOfADoubleTapIsNotForTheNextSong() async {
    let pair = Pair(rest: 0.2)
    await pair.start()
    pair.act = { request in
      _ = pair.host.change(playing: song(request.at + 1))
      return (true, "")
    }
    await pair.watch.press(.next)
    await pair.watch.press(.next)
    #expect(pair.done.map(\.at) == [0] && pair.watch.screen == .playing(song(1)))
    try? await Task.sleep(for: .milliseconds(400))
    await pair.watch.press(.next)
    #expect(pair.done.map(\.at) == [0, 1])
    // also when Next starts to mean Next + send under the finger
    try? await Task.sleep(for: .milliseconds(400))
    pair.tell(song(1))
    pair.tell(song(1, auto: true))
    #expect(!pair.watch.can(.next))
  }

  @Test func onlyTheAnswerGotLostSoThePressIsNotCalledFailed() async {
    let pair = Pair()
    await pair.start()
    pair.act = { request in
      _ = pair.host.change(playing: song(request.at + 1))
      return (true, "")
    }
    pair.link = .lost
    await pair.watch.press(.next)
    #expect(pair.watch.screen == .playing(song(1)) && pair.watch.refused == nil && pair.felt == [.press])
    // and a send that ended in the meantime
    pair.act = { _ in
      _ = pair.host.change(playing: song(1, result: "ok", ended: 1))
      return (true, "")
    }
    pair.link = .lost
    await pair.watch.press(.send)
    #expect(pair.watch.refused == nil && pair.felt == [.press, .press, .success])
  }

  @Test func withALostAnswerASongThatWasNotSentIsFelt() async {
    let pair = Pair()
    await pair.start(song(0, auto: true))
    pair.act = { _ in
      _ = pair.host.change(playing: song(1, note: "Off"))
      return (false, "Off")
    }
    pair.link = .lost
    await pair.watch.press(.next)
    #expect(pair.watch.screen == .playing(song(1, note: "Off")) && pair.felt == [.press, .failure])
  }

  @Test func aPressCutOffByTheLinkIsNotForgotten() async {
    let pair = Pair(patience: 0.2)
    await pair.start()
    pair.link = .held
    async let press: Void = pair.watch.press(.send)
    try? await Task.sleep(for: .milliseconds(50))
    await pair.watch.setReachable(false)
    pair.link = .works
    await pair.watch.setReachable(true)
    #expect(!pair.watch.can(.send)) // still waiting for the answer
    await press
    #expect(pair.done.isEmpty && pair.watch.refused == "" && pair.felt == [.press, .failure] && pair.watch.can(.send))
  }

  @Test func outOfReachThePressIsFeltAsFailedAndTheNextAnswerPutsItRight() async {
    let pair = Pair()
    await pair.start()
    pair.act = { _ in
      _ = pair.host.change(playing: song(0, result: "ok", ended: 1))
      return (true, "")
    }
    pair.link = .cut
    await pair.watch.press(.send)
    #expect(pair.felt == [.press, .failure])
    await pair.watch.setReachable(true)
    #expect(pair.watch.refused == nil && pair.felt == [.press, .failure, .success])
  }

  @Test func aSendThatEndsAtOnceIsFelt() async {
    let pair = Pair()
    await pair.start()
    pair.act = { _ in
      _ = pair.host.change(playing: song(0, result: "err", ended: 1))
      return (true, "")
    }
    await pair.watch.press(.send)
    #expect(pair.felt == [.press, .failure])
    // one that ended while the Watch was out of reach is old news
    await pair.watch.setReachable(false)
    _ = pair.host.change(playing: song(0, result: "ok", ended: 2))
    await pair.watch.setReachable(true)
    #expect(pair.felt.count == 2)
  }

  @Test func withoutAnAnswerItLooksAgain() async {
    let pair = Pair(pause: 0.05)
    pair.link = .noAnswer
    await pair.start()
    #expect(pair.watch.screen == .looking)
    pair.link = .works
    try? await Task.sleep(for: .milliseconds(300))
    #expect(pair.watch.screen == .playing(song(0)))
    let asked = pair.asked
    try? await Task.sleep(for: .milliseconds(200))
    #expect(pair.asked == asked) // it knows, so it is quiet
    // the end of a send got lost while the link was away
    pair.tell(song(0, busy: true))
    await pair.watch.setReachable(false)
    _ = pair.host.change(playing: song(0, result: "ok", ended: 1))
    pair.link = .noAnswer
    await pair.watch.setReachable(true)
    #expect(!pair.watch.can(.send))
    pair.link = .works
    try? await Task.sleep(for: .milliseconds(300))
    #expect(pair.watch.can(.send) && pair.felt == [.success])
  }

  @Test func sendAsIGoAndAnAmpSetByHandLeaveNoSend() async {
    let pair = Pair()
    await pair.start(song(1, auto: true))
    #expect(!pair.watch.can(.send) && pair.watch.can(.next) && pair.watch.can(.previous))
    pair.tell(song(1, link: "none"))
    #expect(!pair.watch.can(.send) && pair.watch.can(.next))
    pair.tell(nil)
    #expect(pair.watch.screen == .noSetlist && !pair.watch.can(.next))
  }

  @Test func theScriptFillsTheRemote() async throws {
    var playing: RemoteState.Playing?
    let folder = FileManager.default.temporaryDirectory.appendingPathComponent("tonepair-\(UUID().uuidString)")
    let engine = Engine(files: try Files(folder: folder), setup: EngineSetup(version: "2", app: "2", system: "iOS", language: "nl", hears: true, fx100: false))
    engine.show = { section, json in
      guard section == "remote" else { return }
      do { playing = try JSONDecoder().decode(RemoteState.Playing?.self, from: json) } catch { Issue.record("\(error)") }
    }
    engine.ask = { _, _, reply in reply(.success(["status": 200, "text": "{}"])) }
    _ = try engine.start(source("dist/core.js"))
    await engine.act("pickExample", ["n": 0])
    let id = try JSONDecoder().decode(String.self, from: #require(engine.now("newSet", ["name": "Gig"])))
    for _ in 0..<2 { engine.now("addSong", ["id": id, "recent": 0]) }
    #expect(playing == nil)
    await engine.act("play", ["id": id])
    #expect(playing?.id == id && playing?.songs.count == 2 && playing?.at == 0 && playing?.can == false)
    let answer = try #require(engine.now("remote", ["what": RemoteRequest.What.next.rawValue, "id": id, "at": 0, "title": playing?.title ?? "", "auto": false, "sheet": false]))
    #expect(try JSONDecoder().decode(ShortcutAnswer.self, from: answer).ok)
    #expect(playing?.at == 1)
  }
}
