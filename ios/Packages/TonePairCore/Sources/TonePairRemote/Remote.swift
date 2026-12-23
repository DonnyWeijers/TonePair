// The Watch's side: what the screen shows, which buttons work, and what the wrist feels. A press goes out once, at once, or not
// at all: there is no list of presses, and none is ever tried again.

import Foundation
import Observation

@Observable @MainActor
public final class Remote {
  public enum Screen: Equatable {
    case looking, outOfReach, closed, noSetlist
    case playing(RemoteState.Playing)
  }
  public enum Feel: Equatable, Sendable { case press, success, failure }

  public private(set) var reachable = false
  public private(set) var state: RemoteState?
  /// A press is under way.
  public private(set) var pressing = false
  /// The iPhone did not do the last press: its words, or empty when it gave none.
  public private(set) var refused: String?

  /// Sends a message right now and gives the answer; nil when there is none.
  @ObservationIgnored private let ask: (Data) async -> Data?
  @ObservationIgnored private let feel: (Feel) -> Void
  @ObservationIgnored private let now: () -> Date
  /// Longer than a press is good for, so a press the Watch gave up on is not done after all.
  @ObservationIgnored let patience: TimeInterval
  /// How long the buttons rest when what they do changes under the finger: the second tap of a double tap is not for the next song.
  @ObservationIgnored private let rest: TimeInterval
  /// How long until the next look, while the Watch does not know how things are or a send runs.
  @ObservationIgnored private let pause: TimeInterval
  private var resting = false
  /// The iPhone told how things are since it came in reach, or since a press without an answer.
  private var knows = false
  /// The press that got no answer, with what the Watch showed then. It can have been done.
  @ObservationIgnored private var doubt: (what: RemoteRequest.What, shown: RemoteState.Playing, felt: Bool)?
  @ObservationIgnored private var restTask: Task<Void, Never>?
  @ObservationIgnored private var follow: Task<Void, Never>?

  public init(
    patience: TimeInterval = RemoteRequest.goodFor + 1.5, rest: TimeInterval = 0.7, pause: TimeInterval = 3, now: @escaping () -> Date = { Date() },
    ask: @escaping (Data) async -> Data?, feel: @escaping (Feel) -> Void
  ) {
    self.patience = patience
    self.rest = rest
    self.pause = pause
    self.now = now
    self.ask = ask
    self.feel = feel
  }

  public var screen: Screen {
    guard reachable else { return .outOfReach }
    guard let state else { return .looking }
    guard state.open else { return .closed }
    return state.playing.map(Screen.playing) ?? .noSetlist
  }

  /// Whether this button works now.
  public func can(_ what: RemoteRequest.What) -> Bool {
    guard knows, !pressing, !resting, case .playing(let playing) = screen, !playing.busy else { return false }
    switch what {
    case .look: return true
    case .previous: return playing.at > 0
    case .next: return playing.at + 1 < playing.songs.count
    case .send: return playing.can
    }
  }

  /// A press that is under way goes on: it still gets its answer, or none.
  public func setReachable(_ reachable: Bool) async {
    guard reachable != self.reachable else { return }
    self.reachable = reachable
    knows = false
    follow?.cancel()
    follow = nil
    guard reachable else { return }
    await look()
    keepLooking()
  }

  public func look() async {
    guard reachable, let data = await answer(to: RemoteRequest(.look, of: nil, pressed: now())) else { return }
    take(data.state, answer: true)
  }

  public func press(_ what: RemoteRequest.What) async {
    guard what != .look, can(what), let playing = state?.playing else { return }
    pressing = true
    refused = nil
    doubt = nil
    feel(.press)
    let answer = await answer(to: RemoteRequest(what, of: playing, pressed: now()))
    pressing = false
    if let answer {
      take(answer.state, answer: true)
      guard !answer.ok else { return }
      refused = answer.text
      feel(.failure)
      return
    }
    // only the answer got lost, maybe: how things are now tells whether it was done
    knows = false
    doubt = (what, playing, false)
    await look()
    if doubt != nil {
      doubt?.felt = true
      refused = ""
      feel(.failure)
    }
    keepLooking()
  }

  /// A state the iPhone sent by itself.
  public func receive(_ data: Data) {
    guard let new = try? JSONDecoder().decode(RemoteState.self, from: data) else { return }
    if let state, state.run != new.run {
      Task { await look() } // the app started again, or this is an old message: the answer tells
    } else {
      take(new, answer: false)
    }
  }

  private func take(_ new: RemoteState, answer: Bool) {
    let old = state
    if let old, old.run == new.run, new.number <= old.number { return }
    let before = old?.playing
    let knew = knows
    state = new
    knows = true
    defer { keepLooking() }

    let after = new.playing
    if let before, let after, !before.looksLike(after) { takeRest() }
    let ended = old?.run == new.run && before?.id == after?.id && before?.ended != after?.ended
    if before?.at != after?.at || before?.id != after?.id || after?.busy == true || ended { refused = nil }
    // not for a send that ended long ago, out of reach
    if ended, let after, knew || before?.busy == true || doubt != nil {
      if after.result.kind == "ok" { feel(.success) } else if after.result.kind == "err" { feel(.failure) }
    }
    if let doubt { settle(doubt, with: new, answer: answer) }
  }

  /// Was the press without an answer done? A state the iPhone sent by itself can be from before it; an answer cannot.
  private func settle(_ press: (what: RemoteRequest.What, shown: RemoteState.Playing, felt: Bool), with new: RemoteState, answer: Bool) {
    let after = new.playing
    let sent = after?.busy == true || after?.ended != press.shown.ended
    let by = press.what == .next ? 1 : press.what == .previous ? -1 : 0
    let done = after?.id == press.shown.id && after?.at == press.shown.at + by && (by != 0 || sent)
    guard done || answer else { return }
    doubt = nil
    refused = done ? nil : ""
    // the song did change, and the send that belonged to it did not start: the state says why
    let unsent = done && press.shown.auto && !sent
    if (!done || unsent) && !press.felt { feel(.failure) }
  }

  private func takeRest() {
    guard rest > 0 else { return }
    resting = true
    restTask?.cancel()
    restTask = Task { [weak self, rest] in
      try? await Task.sleep(for: .seconds(rest))
      if !Task.isCancelled { self?.resting = false }
    }
  }

  /// Asks again while the Watch does not know how things are, and during a send, because its end can get lost on the way. A look
  /// changes nothing.
  private func keepLooking() {
    guard follow == nil, shouldLook else { return }
    follow = Task { [weak self, pause] in
      while true {
        try? await Task.sleep(for: .seconds(pause))
        guard !Task.isCancelled, let self else { return }
        guard self.shouldLook else {
          self.follow = nil
          return
        }
        if !self.pressing { await self.look() }
      }
    }
  }

  private var shouldLook: Bool { reachable && (!knows || doubt != nil || state?.playing?.busy == true) }

  /// The answer, or nil after a while without one. An answer that comes later still is not looked at.
  private func answer(to request: RemoteRequest) async -> RemoteAnswer? {
    guard let data = try? JSONEncoder().encode(request) else { return nil }
    let once = Once()
    let reply = await withCheckedContinuation { (done: CheckedContinuation<Data?, Never>) in
      once.waiting = done
      Task { once.give(await ask(data)) }
      Task {
        try? await Task.sleep(for: .seconds(patience))
        once.give(nil)
      }
    }
    return reply.flatMap { try? JSONDecoder().decode(RemoteAnswer.self, from: $0) }
  }

  @MainActor private final class Once {
    var waiting: CheckedContinuation<Data?, Never>?
    func give(_ data: Data?) {
      waiting?.resume(returning: data)
      waiting = nil
    }
  }
}
