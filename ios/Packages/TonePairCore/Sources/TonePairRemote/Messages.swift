// What the Watch and the iPhone say to each other. The Watch asks, the iPhone decides and tells how things are now. Nothing here
// is ever kept for later: a press is good for a moment, and only for the song the Watch showed.

import Foundation

/// How things are on the iPhone.
public struct RemoteState: Codable, Equatable, Sendable {
  /// The setlist that plays: the script's "remote" view (src/native/play.ts).
  public struct Playing: Codable, Equatable, Sendable {
    public struct Result: Codable, Equatable, Sendable {
      public let kind: String
      public let text: String
      public init(kind: String, text: String) {
        self.kind = kind
        self.text = text
      }
    }
    public let id: String
    public let name: String
    public let at: Int
    public let songs: [String]
    public let position: String
    public let title: String
    public let type: String
    /// "ready", "off", "target", or "none" for an amp that is set by hand.
    public let link: String
    public let auto: Bool
    public let busy: Bool
    /// Send can run now.
    public let can: Bool
    public let result: Result
    /// Another number: a send ended, however fast.
    public let ended: Int
    /// "Send as I go" went off at this song, in words; else empty.
    public let note: String

    public init(
      id: String, name: String, at: Int, songs: [String], position: String, title: String, type: String, link: String, auto: Bool, busy: Bool,
      can: Bool, result: Result, ended: Int, note: String
    ) {
      self.id = id
      self.name = name
      self.at = at
      self.songs = songs
      self.position = position
      self.title = title
      self.type = type
      self.link = link
      self.auto = auto
      self.busy = busy
      self.can = can
      self.result = result
      self.ended = ended
      self.note = note
    }

    /// The same buttons, doing the same.
    func looksLike(_ other: Playing) -> Bool { id == other.id && at == other.at && title == other.title && auto == other.auto }
  }

  /// Which run of the iPhone app this is, and the how-manieth state of it: within a run the newest one counts. Which of two runs is
  /// the newer one only an answer tells, not a clock: the iPhone's can be set back.
  public let run: UUID
  public let number: Int
  /// The app is on the iPhone's screen. In the background iOS can stop it in the middle of a send, so then it takes no press.
  public let open: Bool
  public let playing: Playing?

  public init(run: UUID, number: Int, open: Bool, playing: Playing?) {
    self.run = run
    self.number = number
    self.open = open
    self.playing = playing
  }
}

/// From the Watch to the iPhone.
public struct RemoteRequest: Codable, Equatable, Sendable {
  public enum What: String, Codable, Sendable {
    /// How are things? Changes nothing.
    case look
    case previous, next, send
  }
  public let what: What
  /// What the Watch showed: the setlist, the song, and whether Next and Previous also send. The press counts for that alone.
  public let id: String
  public let at: Int
  public let title: String
  public let auto: Bool
  public let pressed: Date

  /// The Watch and the iPhone keep the same time. iOS can hold a message back; one that arrives later than this is not done.
  public static let goodFor: TimeInterval = 2.5

  public init(_ what: What, of playing: RemoteState.Playing?, pressed: Date) {
    self.what = what
    id = playing?.id ?? ""
    at = playing?.at ?? 0
    title = playing?.title ?? ""
    auto = playing?.auto ?? false
    self.pressed = pressed
  }

  /// Whether the iPhone may still do it. A clock that runs ahead makes a press just as doubtful.
  public func isFresh(at now: Date) -> Bool { abs(now.timeIntervalSince(pressed)) <= Self.goodFor }
}

/// The iPhone's answer to a request.
public struct RemoteAnswer: Codable, Equatable, Sendable {
  public let ok: Bool
  /// Why not, in words.
  public let text: String
  public let state: RemoteState

  public init(ok: Bool, text: String, state: RemoteState) {
    self.ok = ok
    self.text = text
    self.state = state
  }
}

/// The iPhone's side: numbers the states and lets a press through or not. `press` hands it to the script, which checks the rest.
@MainActor
public final class RemoteHost {
  private let run = UUID()
  private var number = 0
  private var playing: RemoteState.Playing?
  private var open = false
  private let now: () -> Date
  private let press: (RemoteRequest) -> (ok: Bool, text: String)

  public init(now: @escaping () -> Date = { Date() }, press: @escaping (RemoteRequest) -> (ok: Bool, text: String)) {
    self.now = now
    self.press = press
  }

  /// The state for the Watch when something changed.
  public func change(playing: RemoteState.Playing?) -> Data? {
    guard playing != self.playing else { return nil }
    self.playing = playing
    return message()
  }

  public func change(open: Bool) -> Data? {
    guard open != self.open else { return nil }
    self.open = open
    return message()
  }

  public func message() -> Data? { try? JSONEncoder().encode(state()) }

  private func state() -> RemoteState {
    number += 1
    return RemoteState(run: run, number: number, open: open, playing: playing)
  }

  /// The answer to a message of the Watch. Nil for one this version does not know.
  public func answer(_ data: Data) -> Data? {
    guard let request = try? JSONDecoder().decode(RemoteRequest.self, from: data) else { return nil }
    var result = (ok: true, text: "")
    if request.what != .look { result = open && request.isFresh(at: now()) ? press(request) : (false, "") }
    return try? JSONEncoder().encode(RemoteAnswer(ok: result.ok, text: result.text, state: state())) // after the press
  }
}
