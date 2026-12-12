// The FX100 over Apple's ExternalAccessory framework: find it, open a session on its protocol, pass bytes both ways.
// Everything runs on the main thread (notifications and the streams' run loop).

import ExternalAccessory
import SwiftUI

enum LinkError: LocalizedError {
  case notFound
  case openFailed(String)

  // "Name: message", so the page can tell "nothing chosen" apart from other errors (see serial-shim.js).
  var errorDescription: String? {
    switch self {
    case .notFound:
      return "NotFoundError: Geen FX100 gevonden. Koppel de FX100 in Instellingen > Bluetooth, sluit de AMPLIFi Remote-app en kijk op het tabblad FX100-test welke accessoires de app ziet."
    case .openFailed(let p):
      return "NetworkError: De FX100 is gevonden, maar de verbinding (\(p)) ging niet open. Is de AMPLIFi Remote-app nog verbonden? Sluit die app helemaal en probeer het opnieuw."
    }
  }
}

final class AccessoryLink: NSObject, ObservableObject, StreamDelegate {
  /// The protocols this app declares in Info.plist. iOS only shows and opens accessories that speak one of them.
  let declared: [String] =
    Bundle.main.object(forInfoDictionaryKey: "UISupportedExternalAccessoryProtocols") as? [String] ?? []

  @Published private(set) var accessories: [EAAccessory] = []
  @Published private(set) var lines: [String] = []
  @Published private(set) var isOpen = false

  /// Bytes from the FX100, and the end of the session; set by the page bridge.
  var onData: ((Data) -> Void)?
  var onClosed: (() -> Void)?

  private var session: EASession?
  private var pending = Data()
  private var rxChunks = 0
  private var txChunks = 0
  private var rxBytes = 0
  private var txBytes = 0

  override init() {
    super.init()
    EAAccessoryManager.shared().registerForLocalNotifications()
    let nc = NotificationCenter.default
    nc.addObserver(self, selector: #selector(changed(_:)), name: .EAAccessoryDidConnect, object: nil)
    nc.addObserver(self, selector: #selector(changed(_:)), name: .EAAccessoryDidDisconnect, object: nil)
    log("Opgegeven protocollen: " + (declared.isEmpty ? "geen" : declared.joined(separator: ", ")))
    refresh()
  }

  func log(_ text: String) {
    let t = Date().formatted(date: .omitted, time: .standard)
    lines.append("\(t)  \(text)")
    if lines.count > 400 { lines.removeFirst(lines.count - 400) }
  }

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

  /// Name, maker, model, versions and protocols. Not the serial number: the log is meant to be shared.
  func describe(_ a: EAAccessory) -> String {
    let protocols = a.protocolStrings.isEmpty ? "geen" : a.protocolStrings.joined(separator: ", ")
    return "\(a.name) (\(a.manufacturer), model \(a.modelNumber), firmware \(a.firmwareRevision), "
      + "hardware \(a.hardwareRevision)), protocollen: \(protocols)"
  }

  /// The first connected accessory that speaks one of our protocols, with that protocol.
  func target() -> (EAAccessory, String)? {
    for a in EAAccessoryManager.shared().connectedAccessories {
      for p in declared where a.protocolStrings.contains(p) { return (a, p) }
    }
    return nil
  }

  func open() throws {
    close()
    guard let found = target() else {
      log("Geen accessoire met een van de opgegeven protocollen.")
      throw LinkError.notFound
    }
    let (a, p) = found
    guard let s = EASession(accessory: a, forProtocol: p) else {
      log("EASession voor \(p) ging niet open.")
      throw LinkError.openFailed(p)
    }
    session = s
    pending = Data()
    (rxChunks, txChunks, rxBytes, txBytes) = (0, 0, 0, 0)
    for st in [s.inputStream as Stream?, s.outputStream as Stream?] {
      guard let st else { continue }
      st.delegate = self
      st.schedule(in: .main, forMode: .default)
      st.open()
    }
    isOpen = true
    log("Sessie geopend: \(a.name) via \(p)")
  }

  func close() {
    guard let s = session else { return }
    session = nil
    for st in [s.inputStream as Stream?, s.outputStream as Stream?] {
      guard let st else { continue }
      st.close()
      st.remove(from: .main, forMode: .default)
      st.delegate = nil
    }
    isOpen = false
    log("Sessie gesloten (ontvangen \(rxBytes) bytes, verstuurd \(txBytes) bytes)")
  }

  func write(_ d: Data) {
    guard session != nil else { return }
    if txChunks < 8 { log("→ " + hex(d)) }
    txChunks += 1
    txBytes += d.count
    pending.append(d)
    flush()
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

  private func flush() {
    guard let out = session?.outputStream else { return }
    while !pending.isEmpty && out.hasSpaceAvailable {
      let n = pending.withUnsafeBytes { buf in
        out.write(buf.bindMemory(to: UInt8.self).baseAddress!, maxLength: buf.count)
      }
      if n <= 0 { break }
      pending.removeFirst(n)
    }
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
      flush()
    case .errorOccurred:
      log("Fout in de verbinding: " + (st.streamError?.localizedDescription ?? "onbekend"))
      close()
      onClosed?()
    case .endEncountered:
      log("De FX100 sloot de verbinding.")
      close()
      onClosed?()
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
