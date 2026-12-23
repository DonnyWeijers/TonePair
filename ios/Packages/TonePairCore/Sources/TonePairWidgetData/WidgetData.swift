// What the app stores for its widgets and its Live Activity: texts ready to show, from src/native/widgets.ts. Nothing here can
// reach a device: the widgets show this and open the app at the right place.

import Foundation

public struct WidgetData: Codable, Equatable, Sendable {
  public struct Song: Codable, Hashable, Sendable {
    public let title: String
    public let type: String
  }
  public struct Setlist: Codable, Hashable, Identifiable, Sendable {
    public let id: String
    public let name: String
    /// "7 songs".
    public let count: String
    public let songs: [Song]
  }
  /// The setlist that plays, and where the player is.
  public struct Playing: Codable, Hashable, Sendable {
    public struct Result: Codable, Hashable, Sendable {
      /// "ok" only when the device confirmed the send, "err", or empty.
      public let kind: String
      public let text: String
      public init(kind: String, text: String) { (self.kind, self.text) = (kind, text) }
    }
    public let id: String
    public let name: String
    public let n: Int
    public let total: Int
    /// "Song 3 of 7".
    public let position: String
    public let title: String
    public let type: String
    /// Empty at the last song.
    public let next: String
    public let result: Result

    public init(id: String, name: String, n: Int, total: Int, position: String, title: String, type: String, next: String, result: Result) {
      (self.id, self.name, self.n, self.total, self.position) = (id, name, n, total, position)
      (self.title, self.type, self.next, self.result) = (title, type, next, result)
    }
  }
  public struct Knob: Codable, Hashable, Sendable {
    public let label: String
    /// 0 to 10, for the dial.
    public let value: Double
    /// On the scale of the device.
    public let text: String
    /// For VoiceOver: "1.4 of 10".
    public let said: String
  }
  /// The tone that was open last.
  public struct Tone: Codable, Hashable, Sendable {
    public let title: String
    public let type: String
    public let pickup: String
    public let knobs: [Knob]
  }

  public let setlists: [Setlist]
  /// Id of the setlist that was played last.
  public let last: String
  public let playing: Playing?
  public let tone: Tone?

  public static let empty = WidgetData(setlists: [], last: "", playing: nil, tone: nil)

  public init(setlists: [Setlist], last: String, playing: Playing?, tone: Tone?) {
    (self.setlists, self.last, self.playing, self.tone) = (setlists, last, playing, tone)
  }

  /// The setlist of a widget: the chosen one, and without a choice (or when it was deleted) the one played last.
  public func setlist(_ chosen: String?) -> Setlist? {
    setlists.first { $0.id == chosen } ?? setlists.first { $0.id == last } ?? setlists.first
  }

  public func with(playing: Playing?) -> WidgetData { WidgetData(setlists: setlists, last: last, playing: playing, tone: tone) }
}

/// The file in the container that the app and its widgets share.
public struct WidgetFile: Codable, Equatable, Sendable {
  /// A setlist that plays is not believed longer than this: the app can be stopped without a chance to say so.
  public static let playingFor: TimeInterval = 2 * 60 * 60

  public let written: Date
  public let data: WidgetData

  public init(written: Date, data: WidgetData) { (self.written, self.data) = (written, data) }

  public var playingEnds: Date { written.addingTimeInterval(Self.playingFor) }

  /// What is still true at a moment.
  public func data(at now: Date) -> WidgetData { now < playingEnds ? data : data.with(playing: nil) }

  private static func url(_ folder: URL) -> URL { folder.appendingPathComponent("widgets.json") }

  /// Nothing stored yet, or not readable: the widgets show their empty state.
  public static func read(_ folder: URL?) -> WidgetFile? {
    folder.flatMap { try? Data(contentsOf: url($0)) }.flatMap { try? JSONDecoder().decode(WidgetFile.self, from: $0) }
  }

  public func write(_ folder: URL) throws { try JSONEncoder().encode(self).write(to: Self.url(folder), options: .atomic) }
}

/// Where a tap on a widget goes. iOS gives such an address only to the app of the widget.
public enum WidgetLink: Equatable, Sendable {
  /// A setlist, at one of its songs.
  case setlist(String, song: Int?)
  /// A setlist, ready to play. Nothing is sent.
  case start(String)
  case newSetlist, playing, tone, find

  public var url: URL {
    var parts = URLComponents()
    parts.scheme = "tonepair"
    func item(_ name: String, _ value: String?) -> [URLQueryItem] { value.map { [URLQueryItem(name: name, value: $0)] } ?? [] }
    switch self {
    case .setlist(let id, let song):
      parts.host = "setlist"
      parts.queryItems = item("id", id) + item("song", song.map(String.init))
    case .start(let id):
      parts.host = "start"
      parts.queryItems = item("id", id)
    case .newSetlist: parts.host = "newsetlist"
    case .playing: parts.host = "playing"
    case .tone: parts.host = "tone"
    case .find: parts.host = "find"
    }
    return parts.url!
  }

  public init?(_ url: URL) {
    guard url.scheme == "tonepair", let parts = URLComponents(url: url, resolvingAgainstBaseURL: false) else { return nil }
    func value(_ name: String) -> String? { parts.queryItems?.first { $0.name == name }?.value }
    switch parts.host {
    case "setlist":
      guard let id = value("id") else { return nil }
      self = .setlist(id, song: value("song").flatMap { Int($0) })
    case "start":
      guard let id = value("id") else { return nil }
      self = .start(id)
    case "newsetlist": self = .newSetlist
    case "playing": self = .playing
    case "tone": self = .tone
    case "find": self = .find
    default: return nil
    }
  }
}
