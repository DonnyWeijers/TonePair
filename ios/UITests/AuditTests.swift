// Xcode's accessibility audit on every main screen: labels, touch targets, text size, clipped text and contrast. It writes what it
// finds to audit.txt in the folder OUT and does not fail yet: the findings are gone through first (#158).

import XCTest

@MainActor
final class AuditTests: XCTestCase {
  func testTheAccessibilityAuditOfEveryMainScreen() {
    var found: [String] = []
    for screen in ["first", "find", "tone", "device", "connected", "guitar", "save", "sent", "checknew", "check", "more", "problem", "tones", "setlist", "play"] {
      let app = XCUIApplication()
      app.launchArguments = ["-screen", screen]
      app.launch()
      guard app.wait(for: .runningForeground, timeout: 20) else {
        XCTFail("\(screen) did not open")
        continue
      }
      sleep(["connected", "sent"].contains(screen) ? 9 : screen == "check" ? 20 : 4)
      do {
        try app.performAccessibilityAudit { issue in
          let element = issue.element.map { "\"\($0.label)\" type \($0.elementType.rawValue) \($0.frame)" } ?? "no element"
          found.append("\(screen): \(issue.compactDescription) | \(element)")
          return true
        }
      } catch { found.append("\(screen): no audit, \(error.localizedDescription)") }
    }
    let text = found.isEmpty ? "Nothing found" : found.joined(separator: "\n")
    print(text)
    if let out = ProcessInfo.processInfo.environment["OUT"] {
      try? text.write(toFile: "\(out)/audit.txt", atomically: true, encoding: .utf8)
    }
  }
}
