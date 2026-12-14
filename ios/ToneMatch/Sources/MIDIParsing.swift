// The pure parts of the MIDI bridge (MIDIBridge.swift), without CoreMIDI, so ios/Tests can run them anywhere:
// the message parser, and the table of sources the input port listens to.

import Foundation

/// Splits a byte stream into MIDI messages: running status, SysEx across packets, real-time bytes in between.
/// Active sensing and clock are dropped (the page ignores them too).
final class MIDIParser {
  private var msg: [UInt8] = []
  private var need = 0
  private var running: UInt8 = 0
  private var sysex = false

  func feed(_ bytes: UnsafeRawBufferPointer) -> [Data] {
    var out: [Data] = []
    for b in bytes {
      if b >= 0xf8 {
        if b != 0xf8 && b != 0xfe { out.append(Data([b])) }
        continue
      }
      if sysex {
        msg.append(b)
        if b == 0xf7 {
          out.append(Data(msg))
          msg = []
          sysex = false
        } else if b & 0x80 != 0 {  // a status byte ends an unterminated SysEx
          sysex = false
          msg = []
          start(b, &out)
        }
        continue
      }
      if b == 0xf0 {
        sysex = true
        msg = [b]
        running = 0
      } else if b & 0x80 != 0 {
        start(b, &out)
      } else if !msg.isEmpty {
        msg.append(b)
        if msg.count == need { finish(&out) }
      } else if running != 0 {
        msg = [running, b]
        need = Self.length(running)
        if msg.count == need { finish(&out) }
      }
    }
    return out
  }

  private func start(_ status: UInt8, _ out: inout [Data]) {
    msg = [status]
    need = Self.length(status)
    running = status < 0xf0 ? status : 0
    if msg.count == need { finish(&out) }
  }

  private func finish(_ out: inout [Data]) {
    out.append(Data(msg))
    msg = []
  }

  static func length(_ status: UInt8) -> Int {
    switch status {
    case 0x80...0xbf, 0xe0...0xef, 0xf2: return 3
    case 0xc0...0xdf, 0xf1, 0xf3: return 2
    default: return 1
    }
  }
}

/// The MIDI sources the input port listens to, each with a tag (the connection's refCon) and its own parser.
/// A change in the source list only touches the sources that came or went: a SysEx reply that is half-way through
/// on a source that stays is not cut off (a rig-name read while another device is plugged in).
final class SourceTable<Source: Hashable> {
  struct Entry {
    let source: Source
    let id: String
    let parser: MIDIParser
  }

  private var bySource: [Source: Int] = [:]
  private var byTag: [Int: Entry] = [:]
  private var nextTag = 1

  /// Takes the sources present now (with their port ids); returns what to connect, with the new tags, and what to
  /// disconnect. A source whose id changed is reconnected.
  func update(_ present: [(source: Source, id: String)]) -> (connect: [(source: Source, tag: Int)], disconnect: [Source]) {
    var keep = Set<Source>()
    var connect: [(source: Source, tag: Int)] = []
    var disconnect: [Source] = []
    for (source, id) in present {
      if let tag = bySource[source], byTag[tag]?.id == id {
        keep.insert(source)
        continue
      }
      if bySource[source] != nil {
        forget(source)
        disconnect.append(source)
      }
      let tag = nextTag
      nextTag += 1
      bySource[source] = tag
      byTag[tag] = Entry(source: source, id: id, parser: MIDIParser())
      keep.insert(source)
      connect.append((source, tag))
    }
    for source in Array(bySource.keys) where !keep.contains(source) {
      forget(source)
      disconnect.append(source)
    }
    return (connect, disconnect)
  }

  func entry(tag: Int) -> Entry? { byTag[tag] }

  func forget(_ source: Source) {
    if let tag = bySource.removeValue(forKey: source) { byTag[tag] = nil }
  }

  var count: Int { bySource.count }
}
