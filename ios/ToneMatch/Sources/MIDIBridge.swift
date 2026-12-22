// The Kemper (or any MIDI device iOS sees) over CoreMIDI, for the page's Web MIDI shim (midi-shim.js).
// Passes whole MIDI messages both ways; SysEx is reassembled across packets. Callbacks arrive on the main thread.

import CoreMIDI
import Foundation

enum MIDIBridgeError: LocalizedError {
  case os(String, OSStatus)
  case noPort(String)
  case held(String)

  /// "Name: message": the page shows the message, so it is in the app's language.
  var errorDescription: String? {
    switch self {
    case .os(let what, let st): return "InvalidStateError: \(what) (CoreMIDI \(st))."
    case .noPort: return "InvalidAccessError: " + String(localized: "The MIDI output is gone.")
    case .held: return "HeldError: " + String(localized: "Not sent: an earlier MIDI message was refused.")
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
  /// The sources listened to, by tag (refCon). Read on CoreMIDI's thread, so behind the lock.
  private let sources = SourceTable<MIDIEndpointRef>()

  init(log: @escaping (String) -> Void) { self.log = log }

  func start() throws {
    if started { return }
    var st = MIDIClientCreateWithBlock("ToneMatch" as CFString, &client) { [weak self] _ in
      DispatchQueue.main.async {
        self?.connectSources()
        self?.onChange?()
      }
    }
    guard st == noErr else { throw MIDIBridgeError.os(String(localized: "Starting MIDI failed"), st) }
    st = MIDIInputPortCreateWithBlock(client, "ToneMatch in" as CFString, &inPort) { [weak self] list, refCon in
      self?.received(list, tag: Int(bitPattern: refCon))
    }
    guard st == noErr else { throw MIDIBridgeError.os(String(localized: "Opening the MIDI input failed"), st) }
    st = MIDIOutputPortCreate(client, "ToneMatch out" as CFString, &outPort)
    guard st == noErr else { throw MIDIBridgeError.os(String(localized: "Opening the MIDI output failed"), st) }
    started = true
    connectSources()
    let p = ports()
    log("MIDI: uitgangen " + (p.outputs.map { logPortName($0.name) }.joined(separator: ", ").nonEmpty ?? "geen")
      + ", ingangen " + (p.inputs.map { logPortName($0.name) }.joined(separator: ", ").nonEmpty ?? "geen"))
  }

  func ports() -> (inputs: [MIDIPortInfo], outputs: [MIDIPortInfo]) {
    let ins = (0..<MIDIGetNumberOfSources()).map { info(MIDIGetSource($0), prefix: "in") }
    let outs = (0..<MIDIGetNumberOfDestinations()).map { info(MIDIGetDestination($0), prefix: "out") }
    return (ins, outs)
  }

  /// Outputs where CoreMIDI refused a message. Later messages to them are not sent until the page has seen the
  /// refusal (`resume`): the rest of a change of several messages (an NRPN is four) must not land without its start.
  /// Only used on the main thread, where the page's messages arrive in order.
  private var refused = Set<String>()

  func resume(_ id: String) { refused.remove(id) }

  /// A new page (or a reload) starts without a refusal it has not seen.
  func resumeAll() { refused.removeAll() }

  func send(to id: String, _ bytes: [UInt8]) throws {
    guard !refused.contains(id) else { throw MIDIBridgeError.held(id) }
    do {
      try sendNow(to: id, bytes)
    } catch {
      refused.insert(id)
      throw error
    }
  }

  private func sendNow(to id: String, _ bytes: [UInt8]) throws {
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
    // MIDIPacketListAdd returns NULL when the message does not fit; the list then has no packet to send.
    guard list.pointee.numPackets == 1 else { throw MIDIBridgeError.os(String(localized: "Building the MIDI message failed"), -1) }
    let st = MIDISend(outPort, dst, list)
    if st != noErr { throw MIDIBridgeError.os(String(localized: "Sending MIDI failed"), st) }
  }

  /// Listen to every source, like the page does (it picks the input that answers). Called again on every CoreMIDI
  /// change: only sources that came or went are touched, so a reply in progress on another source stays whole.
  private func connectSources() {
    guard started else { return }
    let present = (0..<MIDIGetNumberOfSources()).map { MIDIGetSource($0) }.filter { $0 != 0 }
      .map { (source: $0, id: info($0, prefix: "in").id) }
    lock.lock()
    let change = sources.update(present)
    lock.unlock()
    for src in change.disconnect { MIDIPortDisconnectSource(inPort, src) }
    for (src, tag) in change.connect where MIDIPortConnectSource(inPort, src, UnsafeMutableRawPointer(bitPattern: tag)) != noErr {
      lock.lock()
      sources.forget(src)
      lock.unlock()
      log("MIDI: kan niet luisteren naar ingang \(logPortName(info(src, prefix: "in").name))")
    }
  }

  private func received(_ list: UnsafePointer<MIDIPacketList>, tag: Int) {
    lock.lock()
    let entry = sources.entry(tag: tag)
    lock.unlock()
    guard let id = entry?.id, let parser = entry?.parser else { return }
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
    // The unique id survives reconnects; without one (property missing) the endpoint reference keeps two such ports
    // apart for this session.
    var uid: Int32 = 0
    let hasUID = MIDIObjectGetIntegerProperty(ep, kMIDIPropertyUniqueID, &uid) == noErr && uid != 0
    return MIDIPortInfo(
      id: hasUID ? "\(prefix)-\(uid)" : "\(prefix)-ref\(ep)",
      name: string(ep, kMIDIPropertyDisplayName) ?? string(ep, kMIDIPropertyName) ?? "MIDI",
      manufacturer: string(ep, kMIDIPropertyManufacturer) ?? "")
  }

  private func string(_ obj: MIDIObjectRef, _ key: CFString) -> String? {
    var s: Unmanaged<CFString>?
    guard MIDIObjectGetStringProperty(obj, key, &s) == noErr, let v = s?.takeRetainedValue() else { return nil }
    return v as String
  }
}

extension String {
  fileprivate var nonEmpty: String? { isEmpty ? nil : self }
}
