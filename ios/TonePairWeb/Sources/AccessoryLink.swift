// The FX100 over Apple's ExternalAccessory framework: find it, open a session on its protocol, pass bytes both ways.
// Everything runs on the main thread (notifications and the streams' run loop). Only in the sideload build (FX100):
// the App Store build leaves this file out, see project.yml.

import ExternalAccessory
import SwiftUI

enum LinkError: LocalizedError {
  case notFound
  case cancelled
  case openFailed(String)
  /// There is no session: the FX100 is off, out of range or was disconnected.
  case closed
  /// The FX100 stopped taking bytes, or its stream refused them.
  case stalled

  // "Name: message", so the page can tell "nothing chosen" apart from other errors (see serial-shim.js).
  var errorDescription: String? {
    switch self {
    case .notFound:
      return "NotFoundError: " + String(localized: "No FX100 found. Switch the FX100 on and check in Settings > Bluetooth that it says Connected; if it does not, tap it or pair it again. Close the AMPLIFi Remote app completely and try again.")
    case .cancelled:
      return "NotFoundError: " + String(localized: "No FX100 chosen.")
    case .openFailed(let p):
      return "NetworkError: " + String(localized: "The FX100 was found, but the connection over \(p) did not open. Is the AMPLIFi Remote app still connected? Close that app completely and try again.")
    case .closed:
      return "NetworkError: " + String(localized: "The connection to the FX100 is gone.")
    case .stalled:
      return "NetworkError: " + String(localized: "The FX100 no longer accepts data.")
    }
  }
}

final class AccessoryLink: NSObject, ObservableObject, StreamDelegate {
  /// The protocols this app declares in Info.plist. iOS only shows and opens accessories that speak one of them.
  let declared: [String] =
    Bundle.main.object(forInfoDictionaryKey: "UISupportedExternalAccessoryProtocols") as? [String] ?? []

  @Published private(set) var accessories: [EAAccessory] = []
  @Published private(set) var isOpen = false
  let journal: AppLog

  /// Bytes from the FX100, and the end of the session; set by the page bridge.
  var onData: ((Data) -> Void)?
  var onClosed: (() -> Void)?

  private var session: EASession?
  private var queue = WriteQueue()
  /// The accessory the user chose when more than one fits (its connectionID).
  private var chosen: Int?
  private var rxChunks = 0
  private var txChunks = 0
  private var rxBytes = 0
  private var txBytes = 0

  init(log: AppLog) {
    journal = log
    super.init()
    EAAccessoryManager.shared().registerForLocalNotifications()
    let nc = NotificationCenter.default
    nc.addObserver(self, selector: #selector(changed(_:)), name: .EAAccessoryDidConnect, object: nil)
    nc.addObserver(self, selector: #selector(changed(_:)), name: .EAAccessoryDidDisconnect, object: nil)
    self.log("Opgegeven protocollen: " + (declared.isEmpty ? "geen" : declared.joined(separator: ", ")))
    refresh()
  }

  func log(_ text: String) { journal.add(text) }

  func refresh() {
    accessories = EAAccessoryManager.shared().connectedAccessories
    log("Accessoires: " + (accessories.isEmpty ? "geen" : accessories.map(describe).joined(separator: " | ")))
  }

  @objc private func changed(_ n: Notification) {
    if let a = n.userInfo?[EAAccessoryKey] as? EAAccessory {
      log((n.name == .EAAccessoryDidConnect ? "Verbonden: " : "Verbroken: ") + describe(a))
      if n.name == .EAAccessoryDidDisconnect, session?.accessory?.connectionID == a.connectionID {
        close()
        onClosed?()
      }
    }
    refresh()
  }

  /// Maker, model, versions and protocols. Not the name (its owner can set it) or the serial number: the log is meant to be shared.
  func describe(_ a: EAAccessory) -> String {
    let protocols = a.protocolStrings.isEmpty ? "geen" : a.protocolStrings.joined(separator: ", ")
    return "\(a.manufacturer) (model \(a.modelNumber), firmware \(a.firmwareRevision), "
      + "hardware \(a.hardwareRevision)), protocollen: \(protocols)"
  }

  /// The connected accessories that speak one of our protocols, each with that protocol.
  func targets() -> [(accessory: EAAccessory, protocolName: String)] {
    EAAccessoryManager.shared().connectedAccessories.compactMap { a in
      declared.first { a.protocolStrings.contains($0) }.map { (a, $0) }
    }
  }

  /// Which of them the next open() uses.
  func choose(_ a: EAAccessory) { chosen = a.connectionID }

  func open() throws {
    close()
    let found = targets()
    guard let (a, p) = found.first(where: { $0.accessory.connectionID == chosen }) ?? found.first else {
      log("Geen accessoire met een van de opgegeven protocollen.")
      throw LinkError.notFound
    }
    guard let s = EASession(accessory: a, forProtocol: p) else {
      log("EASession voor \(p) ging niet open.")
      throw LinkError.openFailed(p)
    }
    session = s
    queue = WriteQueue()
    (rxChunks, txChunks, rxBytes, txBytes) = (0, 0, 0, 0)
    for st in [s.inputStream as Stream?, s.outputStream as Stream?] {
      guard let st else { continue }
      st.delegate = self
      // .common, not .default: else nothing arrives while the player scrolls, and a send ends as "no answer"
      st.schedule(in: .main, forMode: .common)
      st.open()
    }
    isOpen = true
    log("Sessie geopend via \(p)")
  }

  func close() {
    guard let s = session else { return }
    session = nil
    for st in [s.inputStream as Stream?, s.outputStream as Stream?] {
      guard let st else { continue }
      st.close()
      st.remove(from: .main, forMode: .common)
      st.delegate = nil
    }
    isOpen = false
    log("Sessie gesloten (ontvangen \(rxBytes) bytes, verstuurd \(txBytes) bytes)")
  }

  /// Hands bytes to the FX100. Throws when they can't be sent, so the page never counts a dropped write as done.
  func write(_ d: Data) throws {
    guard session != nil else { throw LinkError.closed }
    if txChunks < 8 { log("→ " + hex(d)) }
    txChunks += 1
    guard queue.add(d), flush() else {
      fail("De FX100 neemt geen gegevens meer aan.")
      throw LinkError.stalled
    }
    txBytes += d.count
  }

  /// Open, send nothing, log what the FX100 sends by itself, close after a few seconds.
  func listenTest(seconds: Double = 3) {
    do {
      try open()
      log("Luistertest: \(Int(seconds)) s, er wordt niets verstuurd")
      DispatchQueue.main.asyncAfter(deadline: .now() + seconds) { [weak self] in self?.close() }
    } catch {
      log("Luistertest: " + error.localizedDescription)
    }
  }

  /// False when the stream refused bytes.
  private func flush() -> Bool {
    guard let out = session?.outputStream else { return true }
    return queue.flush(hasSpace: { out.hasSpaceAvailable }, write: { out.write($0, maxLength: $1) })
  }

  /// Ends the session and tells the page.
  private func fail(_ reason: String) {
    log(reason)
    close()
    onClosed?()
  }

  func stream(_ st: Stream, handle event: Stream.Event) {
    switch event {
    case .hasBytesAvailable:
      guard let input = st as? InputStream else { return }
      var buf = [UInt8](repeating: 0, count: 4096)
      while input.hasBytesAvailable {
        let n = input.read(&buf, maxLength: buf.count)
        if n <= 0 { break }
        let d = Data(buf[0..<n])
        if rxChunks < 8 { log("← " + hex(d)) }
        rxChunks += 1
        rxBytes += n
        onData?(d)
      }
    case .hasSpaceAvailable:
      if !flush() { fail("De FX100 neemt geen gegevens meer aan.") }
    case .errorOccurred:
      fail("Fout in de verbinding: " + (st.streamError?.localizedDescription ?? "onbekend"))
    case .endEncountered:
      fail("De FX100 sloot de verbinding.")
    default:
      break
    }
  }
}

/// The first bytes as hex and as text, for the log.
func hex(_ d: Data, max: Int = 48) -> String {
  let head = d.prefix(max)
  let h = head.map { String(format: "%02x", $0) }.joined(separator: " ")
  let txt = String(head.map { (0x20...0x7e).contains($0) ? Character(UnicodeScalar($0)) : "." })
  return "\(d.count) B: \(h)\(d.count > max ? " …" : "") | \(txt)"
}
