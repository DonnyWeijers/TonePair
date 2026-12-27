// Xcode's accessibility audit on every main screen: labels, touch targets, text size, clipped text and contrast. It writes
// everything to audit.txt in the folder OUT. It fails on a small touch target, a missing label or a wrong trait. The rest is only a
// report, because much of it is not so: text that lies under the send bar "fails" on contrast, a system button on Dynamic Type.

import XCTest

@MainActor
final class AuditTests: XCTestCase {
  func testTheAccessibilityAuditOfEveryMainScreen() {
    var found: [String] = []
    var wrong: [String] = []
    let must: XCUIAccessibilityAuditType = [.hitRegion, .sufficientElementDescription, .trait]
    for screen in ["first", "find", "tone", "device", "connected", "guitar", "save", "sent", "checknew", "check", "checkgraph", "more", "problem", "tones", "setlist", "play"] {
      let app = XCUIApplication()
      app.launchArguments = ["-screen", screen]
      app.launch()
      guard app.wait(for: .runningForeground, timeout: 20) else {
        XCTFail("\(screen) did not open")
        continue
      }
      sleep(["connected", "sent"].contains(screen) ? 9 : screen.hasPrefix("check") && screen != "checknew" ? 20 : 4)
      do {
        try app.performAccessibilityAudit { issue in
          let element = issue.element.map { "\"\($0.label)\" type \($0.elementType.rawValue) \($0.frame)" } ?? "no element"
          let line = "\(screen): \(issue.compactDescription) | \(element)"
          found.append(line)
          if must.contains(issue.auditType) { wrong.append(line) }
          return true
        }
      } catch { wrong.append("\(screen): no audit, \(error.localizedDescription)") }
    }
    let text = found.isEmpty ? "Nothing found" : found.joined(separator: "\n")
    print(text)
    if let out = ProcessInfo.processInfo.environment["OUT"] {
      try? text.write(toFile: "\(out)/audit.txt", atomically: true, encoding: .utf8)
    }
    XCTAssert(wrong.isEmpty, wrong.joined(separator: "\n"))
  }
}
