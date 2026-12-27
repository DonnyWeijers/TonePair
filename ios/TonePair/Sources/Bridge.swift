// What the script asks the app: the network, a file to share, CoreMIDI and, in the sideload app, the FX100. Only passes bytes
// and texts: what goes to a device is decided in the script.

import SwiftUI
import TonePairCore

#if FX100
  import ExternalAccessory
#endif

struct BridgeError: LocalizedError {
  let text: String
  var errorDescription: String? { text }
}

@MainActor
final class Bridge {
  private unowned let engine: Engine
  private let midi: MIDIBridge
  private lazy var listener = SongListener(log: { [log] in log.add($0) })
  private let sound = AudioInput()
  /// The spectrum of what is heard, for the graph of the tone check.
  var onCurve: (Curve) -> Void = { _ in }
  private let log: AppLog
  #if FX100
    private let link: AccessoryLink
  #endif
  /// MusicBrainz asks for application, version and a contact address.
  private let session: URLSession = {
    let setup = URLSessionConfiguration.ephemeral
    setup.timeoutIntervalForRequest = 10
    setup.httpAdditionalHeaders = ["User-Agent": "TonePair/\(AppModel.version) ( https://github.com/DonnyWeijers/TonePair )"]
    return URLSession(configuration: setup)
  }()

  init(engine: Engine, log: AppLog) {
    self.engine = engine
    self.log = log
    midi = MIDIBridge(log: { log.add($0) })
    #if FX100
      link = AccessoryLink(log: log)
      link.onData = { [weak engine] data in MainActor.assumeIsolated { engine?.serialReceived(data) } }
      link.onClosed = { [weak engine] in MainActor.assumeIsolated { engine?.serialClosed() } }
    #endif
    midi.onMessage = { [weak engine] id, message in MainActor.assumeIsolated { engine?.midiIn(id, message) } }
    midi.onChange = { [weak self] in
      MainActor.assumeIsolated {
        guard let self else { return }
        self.engine.midiPorts(self.ports())
      }
    }
    sound.onFrames = { [weak engine] in engine?.heard($0) }
    sound.onCurve = { [weak self] in self?.onCurve($0) }
    sound.onInput = { [weak engine] in engine?.inputChanged($0) }
    sound.onLost = { [weak engine] in engine?.inputLost($0) }
    engine.ask = { [weak self] channel, message, reply in
      guard let self else { return }
      let op = message["op"] as? String ?? ""
      switch channel {
      case "midi": self.midi(op, message, reply)
      case "serial": self.serial(op, message, reply)
      default: self.app(op, message, reply)
      }
    }
  }

  // MARK: the app

  private func app(_ op: String, _ message: [String: Any], _ reply: @escaping Engine.Reply) {
    switch op {
    case "itunes":
      guard let term = message["term"] as? String, let url = itunesSearchURL(term: term) else {
        return reply(.failure(BridgeError(text: "Invalid search")))
      }
      fetch(url) { result in
        reply(result.flatMap { status, text in status == 200 ? .success(text) : .failure(BridgeError(text: "Status \(status)")) })
      }
    case "fetch":
      // the two hosts the search uses, and no other
      guard let url = (message["url"] as? String).flatMap(URL.init), url.scheme == "https", ["musicbrainz.org", "open.spotify.com"].contains(url.host())
      else { return reply(.failure(BridgeError(text: "Address not allowed"))) }
      fetch(url) { reply($0.map { ["status": $0, "text": $1] as [String: Any] }) }
    case "listen":
      listener.stop()
      Task { reply(.success(await sound.start(own: message["own"] as? String ?? "."))) }
    case "stopListening":
      sound.stop()
      reply(.success(true))
    case "file":
      guard let name = message["name"] as? String, let text = message["text"] as? String else { return reply(.failure(BridgeError(text: "No file"))) }
      do {
        try Share.file(name, text) { reply(.success(true)) }
      } catch { reply(.failure(error)) }
    default: reply(.failure(BridgeError(text: "Unknown: \(op)")))
    }
  }

  private func fetch(_ url: URL, _ done: @escaping (Result<(Int, String), Error>) -> Void) {
    Task {
      #if DEBUG
        if let text = StoreShots.answer(url) { return done(.success((200, text))) }
      #endif
      do {
        let (data, response) = try await session.data(from: url)
        guard data.count <= 2_000_000 else { throw BridgeError(text: "The answer is too large") }
        done(.success(((response as? HTTPURLResponse)?.statusCode ?? 0, String(decoding: data, as: UTF8.self))))
      } catch { done(.failure(error)) }
    }
  }

  // MARK: hearing a song

  func hear() async -> [String: Any] {
    await withCheckedContinuation { done in listener.start { done.resume(returning: $0) } }
  }
  func stopHearing() { listener.stop() }

  // MARK: MIDI

  private func ports() -> [String: [[String: String]]] {
    let now = midi.ports()
    return ["inputs": now.inputs.map(\.dict), "outputs": now.outputs.map(\.dict)]
  }

  private func midi(_ op: String, _ message: [String: Any], _ reply: @escaping Engine.Reply) {
    let id = message["id"] as? String ?? ""
    do {
      switch op {
      case "start":
        midi.resumeAll()
        try midi.start()
        reply(.success(ports()))
      case "send":
        guard let bytes = message["data"] as? [NSNumber] else { throw BridgeError(text: "TypeError: No MIDI message") }
        try midi.send(to: id, bytes.map(\.uint8Value))
        reply(.success(true))
      case "resume":
        midi.resume(id)
        reply(.success(true))
      default: throw BridgeError(text: "TypeError: \(op)")
      }
    } catch { reply(.failure(error)) }
  }

  // MARK: the FX100

  private func serial(_ op: String, _ message: [String: Any], _ reply: @escaping Engine.Reply) {
    #if FX100
      do {
        switch op {
        case "request":
          let found = link.targets()
          guard let first = found.first else {
            link.refresh()
            throw LinkError.notFound
          }
          guard found.count > 1 else {
            link.choose(first.accessory)
            return reply(.success(true))
          }
          choose(found.map(\.accessory), reply)
        case "open":
          try link.open()
          reply(.success(true))
        case "write":
          guard let data = (message["data"] as? String).flatMap({ Data(base64Encoded: $0) }) else { throw BridgeError(text: "TypeError: No bytes") }
          try link.write(data)
          reply(.success(true))
        case "close":
          link.close()
          reply(.success(true))
        default: throw BridgeError(text: "TypeError: \(op)")
        }
      } catch { reply(.failure(error)) }
    #else
      reply(.failure(BridgeError(text: "NotFoundError: Not in this app")))
    #endif
  }

  #if FX100
    /// More than one FX100 is connected. The serial number stays out of sight.
    private func choose(_ list: [EAAccessory], _ reply: @escaping Engine.Reply) {
      guard let host = Share.top() else { return reply(.failure(LinkError.cancelled)) }
      let alert = UIAlertController(title: String(localized: "Choose the FX100"), message: nil, preferredStyle: .alert)
      for (n, accessory) in list.enumerated() {
        alert.addAction(UIAlertAction(title: "\(n + 1). \(accessory.name)", style: .default) { [weak self] _ in
          self?.link.choose(accessory)
          reply(.success(true))
        })
      }
      alert.addAction(UIAlertAction(title: String(localized: "Cancel"), style: .cancel) { _ in reply(.failure(LinkError.cancelled)) })
      host.present(alert, animated: true)
    }
  #endif
}

/// The share sheet for a file.
@MainActor
enum Share {
  /// How many sheets, covers and questions are open.
  static func depth() -> Int {
    var count = 0
    var next = root?.presentedViewController
    while let now = next {
      count += 1
      next = now.presentedViewController
    }
    return count
  }

  /// Closes everything on top of the main screen.
  static func close() { root?.dismiss(animated: true) }

  private static var root: UIViewController? {
    let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
    return (scenes.first { $0.activationState == .foregroundActive } ?? scenes.first)?.keyWindow?.rootViewController
  }

  static func top() -> UIViewController? {
    var host = root
    while let next = host?.presentedViewController { host = next }
    return host
  }

  static func file(_ name: String, _ text: String, done: @escaping () -> Void) throws {
    let safe = name.replacingOccurrences(of: "/", with: "-")
    let url = FileManager.default.temporaryDirectory.appendingPathComponent(safe)
    try Data(text.utf8).write(to: url, options: .atomic)
    guard let host = top() else { throw BridgeError(text: "No window") }
    let sheet = UIActivityViewController(activityItems: [url], applicationActivities: nil)
    // on the iPad it needs a place to point at
    sheet.popoverPresentationController?.sourceView = host.view
    sheet.popoverPresentationController?.sourceRect = CGRect(x: host.view.bounds.midX, y: host.view.bounds.midY, width: 0, height: 0)
    sheet.popoverPresentationController?.permittedArrowDirections = []
    host.present(sheet, animated: true, completion: done)
  }
}
