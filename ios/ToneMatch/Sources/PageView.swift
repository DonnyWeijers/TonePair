// The ToneMatch page (bundled ToneMatch.html) in a web view, with navigator.requestMIDIAccess bridged to the Kemper
// (CoreMIDI) and, in the sideload build (FX100), navigator.serial bridged to the FX100 (ExternalAccessory).

import SwiftUI
import WebKit

#if FX100
  import ExternalAccessory
#endif

struct PageView: UIViewRepresentable {
  let log: AppLog
  let connection: ConnectionModel
  #if FX100
    let link: AccessoryLink

    func makeCoordinator() -> PageBridge { PageBridge(log: log, connection: connection, link: link) }
  #else
    func makeCoordinator() -> PageBridge { PageBridge(log: log, connection: connection) }
  #endif

  func makeUIView(context: Context) -> WKWebView {
    let cfg = WKWebViewConfiguration()
    cfg.allowsInlineMediaPlayback = true
    let uc = cfg.userContentController
    // Tells the page it runs in the app (src/lib/env.ts APP), before any page script.
    let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? ""
    // Names the app in the User-Agent of the page's requests: MusicBrainz asks for application, version and a
    // contact URL. "Mobile/15E148" is the default value, kept so the header still reads as an iPhone or iPad.
    cfg.applicationNameForUserAgent =
      "Mobile/15E148 TonePair/\(version) ( https://github.com/DonnyWeijers/tonematch )"
    // The app's language (en or nl, iOS Settings per app): the page speaks it too (src/i18n).
    let language = Bundle.main.preferredLocalizations.first?.hasPrefix("nl") == true ? "nl" : "en"
    uc.addUserScript(
      WKUserScript(
        source: "window.ToneMatchApp = Object.freeze({ platform: 'ios', version: '\(version)', language: '\(language)', hears: \(SongListener.available) });",
        injectionTime: .atDocumentStart, forMainFrameOnly: true))
    var shims = ["midi-shim"]
    #if FX100
      shims.append("serial-shim")
      uc.addScriptMessageHandler(context.coordinator, contentWorld: .page, name: "tmSerial")
    #endif
    for name in shims {
      if let url = Bundle.main.url(forResource: name, withExtension: "js"),
        let js = try? String(contentsOf: url, encoding: .utf8)
      {
        uc.addUserScript(WKUserScript(source: js, injectionTime: .atDocumentStart, forMainFrameOnly: true))
      }
    }
    uc.addScriptMessageHandler(context.coordinator, contentWorld: .page, name: "tmMidi")
    uc.addScriptMessageHandler(context.coordinator, contentWorld: .page, name: "tmApp")

    let wv = WKWebView(frame: .zero, configuration: cfg)
    wv.uiDelegate = context.coordinator
    wv.navigationDelegate = context.coordinator
    #if DEBUG
      if #available(iOS 16.4, *) { wv.isInspectable = true }  // Safari > Develop on a Mac; never in a release build
    #endif
    context.coordinator.webView = wv
    ShortcutRunner.shared.webView = wv
    context.coordinator.followTextSize(wv)
    context.coordinator.load(wv)
    return wv
  }

  func updateUIView(_ view: WKWebView, context: Context) {}
}

final class PageBridge: NSObject, WKScriptMessageHandlerWithReply, WKUIDelegate, WKNavigationDelegate {
  let log: AppLog
  let midi: MIDIBridge
  let connection: ConnectionModel
  private lazy var listener = SongListener(log: { [weak self] in self?.log.add($0) })
  weak var webView: WKWebView?
  #if FX100
    let link: AccessoryLink

    init(log: AppLog, connection: ConnectionModel, link: AccessoryLink) {
      self.log = log
      self.connection = connection
      self.link = link
      self.midi = MIDIBridge(log: { [weak log] in log?.add($0) })
      super.init()
      connection.run = { [weak self] js in self?.run(js) }
      link.onData = { [weak self] d in self?.receive(d) }
      link.onClosed = { [weak self] in self?.run("window.__tmSerialClosed && window.__tmSerialClosed()") }
      connectMidi()
    }
  #else
    init(log: AppLog, connection: ConnectionModel) {
      self.log = log
      self.connection = connection
      self.midi = MIDIBridge(log: { [weak log] in log?.add($0) })
      super.init()
      connection.run = { [weak self] js in self?.run(js) }
      connectMidi()
    }
  #endif

  private func connectMidi() {
    midi.onMessage = { [weak self] id, d in
      self?.run("window.__tmMidiIn && window.__tmMidiIn(\(Self.js(id)), '\(d.base64EncodedString())')")
    }
    midi.onChange = { [weak self] in
      guard let self else { return }
      self.run("window.__tmMidiPorts && window.__tmMidiPorts(\(Self.js(self.midiPorts())))")
    }
  }

  private var textSizeObserver: NSObjectProtocol?

  deinit {
    if let o = textSizeObserver { NotificationCenter.default.removeObserver(o) }
  }

  /// The page has fixed pixel sizes, so the app zooms the whole page with the system text size (Settings > Display &
  /// Brightness > Text Size, and Accessibility > Larger Text), the way page zoom in Safari does. Body text is 17 pt at
  /// the default size; the zoom follows how iOS scales it, kept between 0.85 and 1.75 so the layout still fits.
  func followTextSize(_ wv: WKWebView) {
    applyTextSize(wv)
    textSizeObserver = NotificationCenter.default.addObserver(
      forName: UIContentSizeCategory.didChangeNotification, object: nil, queue: .main
    ) { [weak self, weak wv] _ in
      guard let self, let wv else { return }
      self.applyTextSize(wv)
    }
  }

  private func applyTextSize(_ wv: WKWebView) {
    let traits = UITraitCollection(preferredContentSizeCategory: UIApplication.shared.preferredContentSizeCategory)
    let ratio = UIFontMetrics(forTextStyle: .body).scaledValue(for: 17, compatibleWith: traits) / 17
    wv.pageZoom = min(max(ratio, 0.85), 1.75)
  }

  func load(_ wv: WKWebView) {
    if let page = Bundle.main.url(forResource: "ToneMatch", withExtension: "html") {
      wv.loadFileURL(page, allowingReadAccessTo: page.deletingLastPathComponent())
    } else {
      wv.loadHTMLString(
        "<p style='font:17px -apple-system;padding:2em'>ToneMatch.html is missing from this build. Run ios/setup.sh and build again.</p>",
        baseURL: nil)
    }
  }

  private func run(_ js: String) { webView?.evaluateJavaScript(js, completionHandler: nil) }

  private func midiPorts() -> [String: [[String: String]]] {
    let p = midi.ports()
    return ["inputs": p.inputs.map(\.dict), "outputs": p.outputs.map(\.dict)]
  }

  /// A value as a JavaScript literal (JSON), so names with quotes can't break the script.
  private static func js(_ value: Any) -> String {
    guard let d = try? JSONSerialization.data(withJSONObject: value, options: [.fragmentsAllowed]),
      let s = String(data: d, encoding: .utf8)
    else { return "null" }
    return s
  }

  func userContentController(
    _ userContentController: WKUserContentController, didReceive message: WKScriptMessage,
    replyHandler: @escaping (Any?, String?) -> Void
  ) {
    guard let body = message.body as? [String: Any], let op = body["op"] as? String else {
      replyHandler(nil, "TypeError: onbekend bericht")
      return
    }
    if message.name == "tmMidi" {
      midiMessage(op, body, replyHandler)
      return
    }
    if message.name == "tmApp" {
      appMessage(op, body, replyHandler)
      return
    }
    #if FX100
      serialMessage(op, body, replyHandler)
    #else
      replyHandler(nil, "TypeError: onbekend bericht")
    #endif
  }

  #if FX100
    private func serialMessage(_ op: String, _ body: [String: Any], _ replyHandler: @escaping (Any?, String?) -> Void) {
      switch op {
      case "request":
        // Check it is there now, open it on "open". Only with more than one FX100 there is something to choose.
        let found = link.targets()
        if found.count > 1 {
          chooseAccessory(found.map(\.accessory), replyHandler)
        } else if let only = found.first {
          link.choose(only.accessory)
          replyHandler(true, nil)
        } else {
          link.refresh()
          replyHandler(nil, LinkError.notFound.localizedDescription)
        }
      case "open":
        do {
          try link.open()
          replyHandler(true, nil)
        } catch {
          replyHandler(nil, error.localizedDescription)
        }
      case "write":
        guard let s = body["data"] as? String, let d = Data(base64Encoded: s) else {
          replyHandler(nil, "TypeError: ongeldige gegevens")
          return
        }
        do {
          try link.write(d)
          replyHandler(true, nil)
        } catch {
          replyHandler(nil, error.localizedDescription)
        }
      case "close":
        link.close()
        replyHandler(true, nil)
      default:
        replyHandler(nil, "TypeError: onbekende opdracht \(op)")
      }
    }

    /// Bytes from the FX100 for the page, passed as an argument instead of as script text.
    private func receive(_ d: Data) {
      webView?.callAsyncJavaScript(
        "window.__tmSerialRx && window.__tmSerialRx(data); return true", arguments: ["data": d.base64EncodedString()],
        in: nil, in: .page
      ) { [weak self] result in
        if case .failure(let e) = result { self?.log.add("De pagina nam gegevens niet aan: " + e.localizedDescription) }
      }
    }

    /// Two FX100s with the same name are told apart by their order only: the serial number stays out of sight.
    private func chooseAccessory(_ list: [EAAccessory], _ replyHandler: @escaping (Any?, String?) -> Void) {
      guard let webView, let host = topController(webView) else {
        replyHandler(nil, LinkError.cancelled.localizedDescription)
        return
      }
      let alert = UIAlertController(title: String(localized: "Choose the FX100"), message: nil, preferredStyle: .alert)
      for (i, a) in list.enumerated() {
        alert.addAction(UIAlertAction(title: "\(i + 1). \(a.name)", style: .default) { [weak self] _ in
          self?.link.choose(a)
          replyHandler(true, nil)
        })
      }
      alert.addAction(UIAlertAction(title: String(localized: "Cancel"), style: .cancel) { _ in
        replyHandler(nil, LinkError.cancelled.localizedDescription)
      })
      host.present(alert, animated: true)
    }
  #endif

  /// The controller on top, to present an alert on.
  private func topController(_ webView: WKWebView) -> UIViewController? {
    var host = webView.window?.rootViewController
    while let next = host?.presentedViewController { host = next }
    return host
  }

  /// "connection": the page's connection state for the native connection screen.
  /// "openConnection": opens that screen.
  /// "openSettings": the app's page in the Settings app, to allow the microphone.
  /// "hear": listens which song is playing and answers with it (SongListener.swift). "stopHearing": stops that.
  /// "awake": keeps the screen on while a setlist is played.
  /// "readLog": the app log for a problem report, which the page shows before the user shares it. With the version and the
  /// system, not the iPhone's name or identifiers, and no MIDI port names (logPortName).
  /// "copy": that report on the pasteboard.
  private func appMessage(_ op: String, _ body: [String: Any], _ reply: @escaping (Any?, String?) -> Void) {
    switch op {
    case "itunes":
      // iTunes Search for the page, as text it reads as JSON: on the web it is JSONP, a script from Apple's server
      // that would run next to the MIDI bridge. Only this one endpoint, the URL is built here.
      guard let term = body["term"] as? String, let u = itunesSearchURL(term: term) else {
        reply(nil, "TypeError: ongeldige zoekterm")
        return
      }
      URLSession.shared.dataTask(with: URLRequest(url: u, timeoutInterval: 10)) { data, response, error in
        let ok = (response as? HTTPURLResponse)?.statusCode == 200
        let text = data.flatMap { $0.count <= 1_000_000 ? String(data: $0, encoding: .utf8) : nil }
        DispatchQueue.main.async {
          if let text, ok, error == nil { reply(text, nil) } else { reply(nil, "Error: niet bereikbaar") }
        }
      }.resume()
    case "connection":
      // the page's connection state, for the native connection screen (ConnectionView.swift)
      connection.state = PageConnection(body["state"])
      reply(true, nil)
    case "openConnection":
      // the page asks to connect a device (its action bar): that is the native sheet's job
      connection.open = true
      reply(true, nil)
    case "openSettings":
      // the microphone was refused: iOS asks only once, the switch is on the app's page in Settings
      if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
      reply(true, nil)
    case "hear":
      listener.start { reply($0, nil) }
    case "stopHearing":
      listener.stop()
      reply(true, nil)
    case "awake":
      UIApplication.shared.isIdleTimerDisabled = body["on"] as? Bool ?? false
      reply(true, nil)
    case "readLog":
      let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "?"
      let d = UIDevice.current
      let answer: [String: Any] = [
        "version": version, "system": "\(d.model), \(d.systemName) \(d.systemVersion)", "lines": reportLines(log.lines),
      ]
      reply(answer, nil)
    case "copy":
      guard let text = body["text"] as? String else {
        reply(nil, "TypeError: geen tekst")
        return
      }
      UIPasteboard.general.string = text
      reply(true, nil)
    default:
      reply(nil, "TypeError: onbekende opdracht \(op)")
    }
  }

  private func midiMessage(_ op: String, _ body: [String: Any], _ reply: @escaping (Any?, String?) -> Void) {
    switch op {
    case "start":
      midi.resumeAll()
      do {
        try midi.start()
        reply(midiPorts(), nil)
      } catch {
        reply(nil, error.localizedDescription)
      }
    case "send":
      guard let id = body["id"] as? String, let nums = body["data"] as? [NSNumber] else {
        reply(nil, "TypeError: ongeldig MIDI-bericht")
        return
      }
      do {
        try midi.send(to: id, nums.map { $0.uint8Value })
        reply(true, nil)
      } catch {
        reply(nil, error.localizedDescription)
      }
    case "resume":
      if let id = body["id"] as? String { midi.resume(id) }
      reply(true, nil)
    default:
      reply(nil, "TypeError: onbekende MIDI-opdracht \(op)")
    }
  }

  // Navigation: the web view only ever shows the bundled page. Links to the web (the store link next to a cover, the
  // version in the footer) open in Safari; anything else that would navigate away is refused.

  private var lastOutside: (url: URL, at: Date)?

  private func isBundled(_ url: URL) -> Bool {
    guard url.isFileURL, let root = Bundle.main.resourceURL?.standardizedFileURL.path else { return false }
    let path = url.standardizedFileURL.path
    return path == root || path.hasPrefix(root + "/")
  }

  /// http(s) and mailto only, once per tap (a target=_blank link can reach both delegate methods below).
  private func openOutside(_ url: URL) {
    guard let scheme = url.scheme?.lowercased(), ["http", "https", "mailto"].contains(scheme) else { return }
    if let last = lastOutside, last.url == url, Date().timeIntervalSince(last.at) < 1 { return }
    lastOutside = (url, Date())
    UIApplication.shared.open(url)
  }

  func webView(
    _ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
    decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
  ) {
    guard let url = navigationAction.request.url else {
      decisionHandler(.cancel)
      return
    }
    if isBundled(url) || url.scheme == "about" {
      decisionHandler(.allow)
      return
    }
    if navigationAction.targetFrame?.isMainFrame ?? true { openOutside(url) }
    decisionHandler(.cancel)
  }

  /// target=_blank: no second web view, the link opens in Safari.
  func webView(
    _ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
    for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures
  ) -> WKWebView? {
    if let url = navigationAction.request.url { openOutside(url) }
    return nil
  }

  /// The page's confirm() (deleting one of your guitars). Without this, WKWebView answers every confirm() with Cancel.
  func webView(
    _ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
    initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void
  ) {
    guard let host = topController(webView) else {
      completionHandler(false)
      return
    }
    let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
    alert.addAction(UIAlertAction(title: String(localized: "Cancel"), style: .cancel) { _ in completionHandler(false) })
    alert.addAction(UIAlertAction(title: String(localized: "OK"), style: .default) { _ in completionHandler(true) })
    host.present(alert, animated: true)
  }

  /// iOS can stop the web content process (memory pressure, long in the background): the view would stay blank.
  /// Load the page again; settings and saved tones are in its localStorage, so they come back with it.
  func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
    log.add("De pagina is door iOS gestopt en opnieuw geladen.")
    listener.stop()
    UIApplication.shared.isIdleTimerDisabled = false  // a setlist does not go on after this
    #if FX100
      link.close()
    #endif
    load(webView)
  }

  // Microphone for the tone analysis: let iOS ask the user.
  func webView(
    _ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin,
    initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType,
    decisionHandler: @escaping (WKPermissionDecision) -> Void
  ) {
    decisionHandler(.prompt)
  }
}
