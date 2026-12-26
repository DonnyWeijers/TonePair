// The views of src/native/ as Swift values: texts ready to show, and what is possible now. A test reads them from the real
// script, so a field that changes there fails here.

import Foundation

public struct Named: Decodable, Hashable, Identifiable, Sendable {
  public let id: String
  public let name: String
}

public struct Status: Decodable, Hashable, Sendable {
  public let text: String
  /// "ok", "err" or empty.
  public let kind: String

  public init(text: String, kind: String) { (self.text, self.kind) = (text, kind) }
}

public struct Boot: Decodable, Sendable {
  public struct Device: Decodable, Hashable, Identifiable, Sendable {
    public let id: String
    public let name: String
    public let blurb: String
  }
  public let texts: [String: String]
  public let devices: [Device]
  /// The first visit: the two questions come first.
  public let first: Bool
}

/// The tone on the card.
public struct ToneView: Decodable, Equatable, Sendable {
  public struct Knob: Decodable, Hashable, Identifiable, Sendable {
    public let key: String
    public let label: String
    public let value: Double
    /// The value on the scale of the device.
    public let text: String
    public let start: Double
    public var id: String { key }
  }
  public struct EffectType: Decodable, Hashable, Identifiable, Sendable {
    public let id: Int
    public let name: String
  }
  public struct Block: Decodable, Hashable, Identifiable, Sendable {
    public let id: String
    public let name: String
    public let title: String
    public let on: Bool
    /// It can be switched off.
    public let fx: Bool
    public let tip: String
    public let knobs: [Knob]
    public let types: [EffectType]
    public let type: Int
    public let slots: [String]
    public let slot: String
  }
  public struct Effect: Decodable, Hashable, Identifiable, Sendable {
    public let id: String
    public let name: String
    public let `where`: String
    public let role: String
    public let values: String
  }
  public struct Guitar: Decodable, Hashable, Sendable {
    public let id: String
    public let name: String
    public let note: String
  }
  public let title: String
  public let artist: String
  public let artwork: String
  /// The song in Apple Music.
  public let page: String
  public let eyebrow: String
  /// Exactly as it is in My tones.
  public let saved: Bool
  public let mine: Bool
  /// "Show the suggestion" or "Show my saved tone"; empty when there is only one.
  public let toggle: String
  public let description: String
  public let recording: String
  /// The genre tags of MusicBrainz that were used: empty when nothing was looked up, nil when they could not be reached.
  public let tags: String?
  public let note: String
  public let type: Named
  public let types: [Named]
  public let previous: Bool
  public let next: Bool
  public let part: String
  public let partTip: String
  public let guitar: Guitar
  public let core: [Knob]
  public let blocks: [Block]
  public let effects: [Effect]
  public let live: Bool
  public let canLive: Bool
}

/// The main button and what is known about the last send.
public struct BarView: Decodable, Equatable, Sendable {
  public struct Chip: Decodable, Hashable, Sendable {
    public let ok: Bool
    public let text: String
  }
  public struct Row: Decodable, Hashable, Sendable {
    public let label: String
    public let expected: String
    public let actual: String
    /// match, mismatch, unknown or skipped.
    public let state: String
    public let detail: String
  }
  public struct Report: Decodable, Hashable, Sendable {
    public let summary: String
    public let note: String
    public let rows: [Row]
  }
  public let state: String
  /// What the main button does: connect, target, send, wait, check or nothing.
  public let op: String
  public let main: String
  public let progress: Double?
  public let chip: Chip?
  public let canKeep: Bool
  public let canUndo: Bool
  public let lost: String
  public let status: Status
  public let report: Report?
}

public struct DeviceView: Decodable, Equatable, Sendable {
  public struct Step: Decodable, Hashable, Sendable {
    public let title: String
    public let body: String
    /// done, now or empty.
    public let state: String
  }
  public struct Target: Decodable, Hashable, Identifiable, Sendable {
    public let id: String
    public let label: String
  }
  public struct Kemper: Decodable, Hashable, Sendable {
    public let inputs: [Named]
    public let input: String
    public let outputs: [Named]
    public let output: String
    public let channel: Int
    public let proto: String
    public let autoRig: Bool
    public let scanning: Bool
    public let scanned: Int
    public let count: String
    public let scan: Status
    public let diagnosis: String
    public let monitor: String
  }
  public struct FX100: Decodable, Hashable, Sendable {
    public let info: String
    public let ready: Bool
    public let read: Status
    public let canChangeAmp: Bool
    public let changeAmp: Bool
    public let amp: String
    public let log: String
  }
  public struct Midi: Decodable, Hashable, Sendable {
    public struct Knob: Decodable, Hashable, Identifiable, Sendable {
      public let key: String
      public let label: String
      public let number: Int?
      public var id: String { key }
    }
    public let name: String
    public let channel: Int
    public let output: String
    public let outputs: [Named]
    public let knobs: [Knob]
    public let field: Status
  }
  public struct Amps: Decodable, Hashable, Sendable {
    public struct Amp: Decodable, Hashable, Identifiable, Sendable {
      public let id: String
      public let name: String
      public let eq: String
      public let master: Bool
      public let reverb: Bool
      public let delay: Bool
      public let scale: String
    }
    public let chosen: String
    public let mine: [Amp]
    public let eqs: [Named]
    public let scales: [Named]
  }
  public let id: String
  public let name: String
  public let short: String
  public let blurb: String
  /// none, off, target or ready.
  public let link: String
  public let busy: Bool
  public let status: Status
  public let state: String
  /// The word next to the symbol in the toolbar.
  public let chip: String
  /// ok, on, err or empty.
  public let lamp: String
  /// The label of the connect button; empty when there is nothing to connect.
  public let connect: String
  public let steps: [Step]
  public let help: [String]
  public let targets: [Target]
  public let target: String
  public let targetName: String
  public let demo: Bool
  public let canDemo: Bool
  /// Why this app can't send to it.
  public let cannot: String
  /// It makes a file instead of sending.
  public let file: Bool
  public let kemper: Kemper?
  public let fx100: FX100?
  public let midi: Midi?
  public let amps: Amps?
}

public struct FindView: Decodable, Equatable, Sendable {
  public struct Song: Decodable, Hashable, Sendable {
    public let title: String
    public let facts: String
    public let saved: Bool
  }
  public struct Failed: Decodable, Hashable, Sendable {
    /// none, offline or unreachable.
    public let why: String
    public let title: String
    public let text: String
    public let tips: [String]
  }
  public let busy: Bool
  public let status: Status
  public let title: String
  public let results: [Song]
  public let failed: Failed?
  public let recent: [Song]
  public let examples: [Song]
}

public struct HeardSong: Decodable, Hashable, Sendable {
  public let title: String
  public let artist: String
  public let artwork: String
  public let page: String
  public let type: String
}

public struct GuitarsView: Decodable, Equatable, Sendable {
  public struct Own: Decodable, Hashable, Identifiable, Sendable {
    public let id: String
    public let name: String
    public let base: String
    public let type: String
    /// -1 quieter than average, 0, or 1 louder.
    public let trim: Int
  }
  public struct Kind: Decodable, Hashable, Identifiable, Sendable {
    public let id: String
    public let name: String
    public let blurb: String
  }
  public let chosen: String
  public let mine: [Own]
  public let types: [Kind]
  public let suggested: String
}

public struct Said: Decodable, Equatable, Sendable {
  public let id: Int
  public let text: String
  public let undo: Bool
}

public struct LibraryView: Decodable, Equatable, Sendable {
  public struct Tone: Decodable, Hashable, Identifiable, Sendable {
    public let id: String
    public let title: String
    public let facts: String
  }
  public struct Group: Decodable, Hashable, Sendable {
    public let artist: String
    public let tones: [Tone]
  }
  public let count: Int
  public let title: String
  public let groups: [Group]
}

/// What a tone can be saved for.
public struct SaveView: Decodable, Equatable, Sendable {
  public struct Option: Decodable, Hashable, Sendable {
    public let scope: String
    public let title: String
    public let note: String
    public let name: String
    /// The id of the tone it takes the place of, or empty.
    public let replaces: String
  }
  public let options: [Option]
  public let first: String
  public let facts: String
}

public struct ShareView: Decodable, Equatable, Sendable {
  public let name: String
  public let facts: String
  public let link: String
  public let message: String
  /// The QR code as rows of 0 and 1; empty when the link is too long for one.
  public let code: [String]
}

/// Sheets that wait for an answer: a tone from a link and a file with tones.
public struct AsksView: Decodable, Equatable, Sendable {
  public struct Knob: Decodable, Hashable, Sendable {
    public let label: String
    public let text: String
    public let value: Double
  }
  public struct Link: Decodable, Hashable, Sendable {
    public let name: String
    public let facts: String
    public let core: [Knob]
    public let guitar: String
    public let exists: Bool
    public let mine: String
    public let same: Bool
  }
  public struct File: Decodable, Hashable, Sendable {
    public let name: String
    public let made: String
    public let lines: [String]
    public let exists: [String]
    /// mine, file or both.
    public let keep: String
    public let out: [String]
    /// The label of the import button; empty when there is nothing to import.
    public let go: String
  }
  public let link: Link?
  public let file: File?
}

/// "Keep in sync with iCloud".
public struct CloudView: Decodable, Equatable, Sendable {
  public struct Problem: Decodable, Hashable, Sendable {
    public let title: String
    public let text: String
    /// Settings can solve it.
    public let settings: Bool
  }
  public struct Join: Decodable, Hashable, Sendable {
    public struct Count: Decodable, Hashable, Sendable {
      public let n: Int
      public let label: String
    }
    public let counts: [Count]
    public let text: String
  }
  /// none (not in this build), off, wait, on or full.
  public let state: String
  public let text: String
  public let problem: Problem?
  /// Both sides have tones: the player says first whether they are joined.
  public let join: Join?
  public var isOn: Bool { state != "none" && state != "off" }
}

public struct SetlistView: Decodable, Hashable, Identifiable, Sendable {
  public struct Song: Decodable, Hashable, Sendable {
    public let title: String
    public let facts: String
    public let hasTone: Bool
  }
  public let id: String
  public let name: String
  public let facts: String
  public let songs: [Song]
}

/// The songs that can go in a setlist.
public struct AddView: Decodable, Equatable, Sendable {
  public struct Song: Decodable, Hashable, Identifiable, Sendable {
    public let id: String
    public let title: String
    public let facts: String
    public let added: Bool
  }
  public let tones: [Song]
  public let recent: [Song]
}

public struct PlayView: Decodable, Equatable, Sendable {
  public struct Ask: Decodable, Hashable, Sendable {
    public let title: String
    public let note: String
  }
  public struct Song: Decodable, Hashable, Sendable {
    public let title: String
    public let facts: String
    public let sent: Bool
  }
  public let name: String
  public let position: String
  public let at: Int
  public let title: String
  public let artist: String
  public let type: String
  public let core: [AsksView.Knob]
  public let status: Status
  public let hasReport: Bool
  public let op: String
  public let main: String
  public let auto: Bool
  public let canAuto: Bool
  public let showAuto: Bool
  public let autoNote: String
  public let ask: Ask?
  public let previous: Bool
  public let previousLabel: String
  public let next: Bool
  public let nextLabel: String
  public let nextSong: String
  public let songs: [Song]
}

/// What a shortcut or Siri answers.
public struct ShortcutAnswer: Decodable, Equatable, Sendable {
  public let ok: Bool
  public let text: String
}

/// "Check my tone", while its screen is open.
public struct CheckView: Decodable, Equatable, Sendable {
  public let artist: String
  public struct Meter: Decodable, Equatable, Sendable {
    public struct Band: Decodable, Hashable, Sendable {
      public let name: String
      public let value: String
      /// -1 to 1: how far below or above the tone that was kept.
      public let fill: Double
      /// The difference counts.
      public let off: Bool
      public let note: String
    }
    public struct Try: Decodable, Hashable, Sendable {
      public let label: String
      public let note: String
      public let ready: Bool
    }
    /// "wait", "far", "close" or "matched".
    public let state: String
    public let percent: Int?
    public let word: String
    public let detail: String
    public let vs: String
    public let legend: String
    public let bands: [Band]
    /// The state once it holds still, and that as a sentence.
    public let settled: String
    public let said: String
    public let `try`: Try?
    public let hint: String
    public let matched: Bool
    public let stuck: String
    public let again: Bool
  }
  public struct Result: Decodable, Equatable, Sendable {
    public struct Row: Decodable, Hashable, Sendable {
      public let name: String
      public let ref: String
      public let now: String
      public let diff: String
      public let clear: Bool
    }
    public let notes: [String]
    public let lines: [String]
    /// The one knob to try.
    public let first: String
    public let rows: [Row]
  }
  public struct Failure: Decodable, Equatable, Sendable {
    /// The switch is in the system's Settings.
    public let settings: Bool
    public let title: String
    public let text: String
    public let steps: [String]
    public let detail: String
  }
  public struct Reference: Decodable, Hashable, Identifiable, Sendable {
    public let id: Double
    public let name: String
  }
  public let song: String
  public let type: String
  public let input: String
  public let listening: Bool
  /// "measure", "tune" or empty.
  public let running: String
  public let canSkip: Bool
  public let status: Status
  public let turns: [String]
  public let fail: Failure?
  /// The lead part is on: only the rhythm part is compared.
  public let solo: Bool
  public let reference: Bool
  /// The reference is the tone type, not a saved tone.
  public let byType: Bool
  public let noRef: String
  public let meter: Meter
  public let result: Result?
  public let canTune: Bool
  public let refs: [Reference]
}
