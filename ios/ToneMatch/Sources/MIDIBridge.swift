// The Kemper (or any MIDI device iOS sees) over CoreMIDI, for the page's Web MIDI shim (midi-shim.js).
// Passes whole MIDI messages both ways; SysEx is reassembled across packets. Callbacks arrive on the main thread.

import CoreMIDI
import Foundation

enum MIDIBridgeError: LocalizedError {
  case os(String, OSStatus)
  case noPort(String)

  var errorDescription: String? {
    switch self {
    case .os(let what, let st): return "InvalidStateError: \(what) mislukt (CoreMIDI \(st))."
    case .noPort(let id): return "InvalidAccessError: MIDI-uitgang \(id) bestaat niet (meer)."
    }
  }
}

struct MIDIPortInfo {
  let id: String
  let name: String
  let manufacturer: String
  var dict: [String: String] { ["id": id, "name": name, "manufacturer": manufacturer] }
}

final class MIDIBridge {
  /// A complete MIDI message from the input with this id.
  var onMessage: ((String, Data) -> Void)?
  /// Ports were added or removed.
  var onChange: (() -> Void)?
  let log: (String) -> Void

  private var client = MIDIClientRef()
  private var inPort = MIDIPortRef()
  private var outPort = MIDIPortRef()
  private var started = false
  private let lock = NSLock()
  /// Connection tag (refCon) -> input id, and the parser per tag. Read on CoreMIDI's thread.
  private var tags: [Int: String] = [:]
  private var parsers: [Int: MIDIParser] = [:]
  private var connected: [MIDIEndpointRef] = []
  private var nextTag = 1

  init(log: @escaping (String) -> Void) { self.log = log }

  func start() throws {
    if started { return }
    var st = MIDIClientCreateWithBlock("ToneMatch" as CFString, &client) { [weak self] _ in
      DispatchQueue.main.async {
        self?.connectSources()
        self?.onChange?()
      }
    }
    guard st == noErr else { throw MIDIBridgeError.os("MIDI starten", st) }
    st = MIDIInputPortCreateWithBlock(client, "ToneMatch in" as CFString, &inPort) { [weak self] list, refCon in
      self?.received(list, tag: Int(bitPattern: refCon))
    }
    guard st == noErr else { throw MIDIBridgeError.os("MIDI-ingang maken", st) }
    st = MIDIOutputPortCreate(client, "ToneMatch out" as CFString, &outPort)
    guard st == noErr else { throw MIDIBridgeError.os("MIDI-uitgang maken", st) }
    started = true
    connectSources()
    let p = ports()
    log("MIDI: uitgangen " + (p.outputs.map(\.name).joined(separator: ", ").nonEmpty ?? "geen")
      + ", ingangen " + (p.inputs.map(\.name).joined(separator: ", ").nonEmpty ?? "geen"))
  }

  func ports() -> (inputs: [MIDIPortInfo], outputs: [MIDIPortInfo]) {
    let ins = (0..<MIDIGetNumberOfSources()).map { info(MIDIGetSource($0), prefix: "in") }
    let outs = (0..<MIDIGetNumberOfDestinations()).map { info(MIDIGetDestination($0), prefix: "out") }
    return (ins, outs)
  }

  func send(to id: String, _ bytes: [UInt8]) throws {
    guard !bytes.isEmpty else { return }
    guard let dst = (0..<MIDIGetNumberOfDestinations()).map({ MIDIGetDestination($0) })
      .first(where: { info($0, prefix: "out").id == id })
    else { throw MIDIBridgeError.noPort(id) }
    let size = 1024 + bytes.count
    let raw = UnsafeMutableRawPointer.allocate(byteCount: size, alignment: 8)
    defer { raw.deallocate() }
    let list = raw.bindMemory(to: MIDIPacketList.self, capacity: 1)
    let first = MIDIPacketListInit(list)
    bytes.withUnsafeBufferPointer { buf in
      _ = MIDIPacketListAdd(list, size, first, 0, bytes.count, buf.baseAddress!)
    }
    let st = MIDISend(outPort, dst, list)
    if st != noErr { throw MIDIBridgeError.os("MIDI versturen", st) }
  }

  /// Listen to every source, like the page does (it picks the input that answers).
  private func connectSources() {
    guard started else { return }
    lock.lock()
    for src in connected { MIDIPortDisconnectSource(inPort, src) }
    connected = []
    tags = [:]
    parsers = [:]
    for i in 0..<MIDIGetNumberOfSources() {
      let src = MIDIGetSource(i)
      let tag = nextTag
      nextTag += 1
      tags[tag] = info(src, prefix: "in").id
      parsers[tag] = MIDIParser()
      if MIDIPortConnectSource(inPort, src, UnsafeMutableRawPointer(bitPattern: tag)) == noErr {
        connected.append(src)
      }
    }
    lock.unlock()
  }

  private func received(_ list: UnsafePointer<MIDIPacketList>, tag: Int) {
    lock.lock()
    let id = tags[tag]
    let parser = parsers[tag]
    lock.unlock()
    guard let id, let parser else { return }
    var messages: [Data] = []
    for packet in list.unsafeSequence() {
      let n = Int(packet.pointee.length)
      let offset = MemoryLayout<MIDIPacket>.offset(of: \MIDIPacket.data)!
      let bytes = UnsafeRawBufferPointer(start: UnsafeRawPointer(packet).advanced(by: offset), count: n)
      messages += parser.feed(bytes)
    }
    guard !messages.isEmpty else { return }
    DispatchQueue.main.async { [weak self] in
      for m in messages { self?.onMessage?(id, m) }
    }
  }

  private func info(_ ep: MIDIEndpointRef, prefix: String) -> MIDIPortInfo {
    var uid: Int32 = 0
    MIDIObjectGetIntegerProperty(ep, kMIDIPropertyUniqueID, &uid)
    return MIDIPortInfo(
      id: "\(prefix)-\(uid)",
      name: string(ep, kMIDIPropertyDisplayName) ?? string(ep, kMIDIPropertyName) ?? "MIDI",
      manufacturer: string(ep, kMIDIPropertyManufacturer) ?? "")
  }

  private func string(_ obj: MIDIObjectRef, _ key: CFString) -> String? {
    var s: Unmanaged<CFString>?
    guard MIDIObjectGetStringProperty(obj, key, &s) == noErr, let v = s?.takeRetainedValue() else { return nil }
    return v as String
  }
}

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

extension String {
  fileprivate var nonEmpty: String? { isEmpty ? nil : self }
}
