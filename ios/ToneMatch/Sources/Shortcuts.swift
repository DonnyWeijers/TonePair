// The Shortcuts app, Siri and the Action button: next or previous song of the setlist that plays, and sending a saved tone.
// The app opens and passes the action to the page (src/ui/shortcuts.ts), which does it with its own controls and checks:
// nothing here talks to a device. What the page answers is what Siri says; a failure stops the shortcut with that text.

import AppIntents
import WebKit

/// A sentence of the page, in the language of the app.
struct ShortcutError: Error, CustomLocalizedStringResourceConvertible {
  let text: String
  var localizedStringResource: LocalizedStringResource { LocalizedStringResource(stringLiteral: text) }
}

@MainActor
final class ShortcutRunner {
  static let shared = ShortcutRunner()
  weak var webView: WKWebView?

  /// Runs an action in the page. A shortcut can start the app, so it waits for the page first.
  func run(_ action: String, name: String = "") async throws -> String {
    for _ in 0..<50 {
      if let webView, await isReady(webView) {
        let answer = try await webView.callAsyncJavaScript(
          "return await window.ToneMatchShortcut(action, name)", arguments: ["action": action, "name": name],
          in: nil, contentWorld: .page)
        guard let answer = answer as? [String: Any], let text = answer["text"] as? String else { break }
        if answer["ok"] as? Bool == true { return text }
        throw ShortcutError(text: text)
      }
      try await Task.sleep(nanoseconds: 200_000_000)
    }
    throw ShortcutError(text: String(localized: "TonePair did not answer. Open the app and try again."))
  }

  private func isReady(_ webView: WKWebView) async -> Bool {
    let ready = try? await webView.callAsyncJavaScript(
      "return typeof window.ToneMatchShortcut === 'function'", arguments: [:], in: nil, contentWorld: .page)
    return ready as? Bool == true
  }
}

struct NextSongIntent: AppIntent {
  static var title: LocalizedStringResource = "Next song"
  static var description = IntentDescription(
    "Goes to the next song of the setlist that is playing. It sends the tone only when Send as I go is on.")
  static var openAppWhenRun = true

  @MainActor
  func perform() async throws -> some IntentResult & ProvidesDialog {
    let text = try await ShortcutRunner.shared.run("next")
    return .result(dialog: IntentDialog(stringLiteral: text))
  }
}

struct PreviousSongIntent: AppIntent {
  static var title: LocalizedStringResource = "Previous song"
  static var description = IntentDescription(
    "Goes back one song in the setlist that is playing. It sends the tone only when Send as I go is on.")
  static var openAppWhenRun = true

  @MainActor
  func perform() async throws -> some IntentResult & ProvidesDialog {
    let text = try await ShortcutRunner.shared.run("previous")
    return .result(dialog: IntentDialog(stringLiteral: text))
  }
}

struct SendToneIntent: AppIntent {
  static var title: LocalizedStringResource = "Send a saved tone"
  static var description = IntentDescription("Opens a tone from My tones and sends it to the connected device.")
  static var openAppWhenRun = true

  @Parameter(title: "Song", requestValueDialog: "Which song?")
  var song: String

  static var parameterSummary: some ParameterSummary {
    Summary("Send the saved tone for \(\.$song)")
  }

  @MainActor
  func perform() async throws -> some IntentResult & ProvidesDialog {
    let text = try await ShortcutRunner.shared.run("send", name: song)
    return .result(dialog: IntentDialog(stringLiteral: text))
  }
}

/// Ready to use without setting anything up: in the Shortcuts app, for the Action button and by voice.
struct ToneMatchShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: NextSongIntent(),
      phrases: ["Next song in \(.applicationName)", "\(.applicationName) next song"],
      shortTitle: "Next song", systemImageName: "forward.fill")
    AppShortcut(
      intent: PreviousSongIntent(),
      phrases: ["Previous song in \(.applicationName)", "\(.applicationName) previous song"],
      shortTitle: "Previous song", systemImageName: "backward.fill")
    AppShortcut(
      intent: SendToneIntent(),
      phrases: ["Send a tone with \(.applicationName)", "Send my tone with \(.applicationName)"],
      shortTitle: "Send a saved tone", systemImageName: "guitars")
  }
}
