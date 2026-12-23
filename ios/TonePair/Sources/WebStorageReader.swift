// Reads what the 1.x app kept in its web view, once, at the first start of 2.0. Changes nothing there.

import WebKit

@MainActor
enum WebStorageReader {
  /// JSON.stringify(localStorage), or nil when the web view gave no answer.
  static func read() async -> String? {
    // the same kind of address as the page of 1.x: every file of the app shares one storage
    guard let page = Bundle.main.url(forResource: "storage", withExtension: "html") else { return nil }
    let loader = Loader()
    let view = WKWebView(frame: .zero, configuration: WKWebViewConfiguration())
    view.navigationDelegate = loader
    view.loadFileURL(page, allowingReadAccessTo: page.deletingLastPathComponent())
    guard await loader.finished(within: 8) else { return nil }
    return try? await view.evaluateJavaScript("JSON.stringify(localStorage)") as? String
  }

  private final class Loader: NSObject, WKNavigationDelegate {
    private var done: CheckedContinuation<Bool, Never>?
    private var result: Bool?

    func finished(within seconds: Double) async -> Bool {
      DispatchQueue.main.asyncAfter(deadline: .now() + seconds) { self.end(false) }
      if let result { return result }
      return await withCheckedContinuation { done = $0 }
    }
    private func end(_ ok: Bool) {
      guard result == nil else { return }
      result = ok
      done?.resume(returning: ok)
      done = nil
    }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { end(true) }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { end(false) }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { end(false) }
  }
}
