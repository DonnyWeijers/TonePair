// The widgets where the player sees them: on the Home Screen, on the Lock Screen and in Control Centre of a simulator. Each step leaves a
// screenshot in the folder OUT, which someone looks at.

import XCTest

@MainActor
final class WidgetTests: XCTestCase {
  private let home = XCUIApplication(bundleIdentifier: "com.apple.springboard")

  override func setUp() async throws { continueAfterFailure = false }

  private func shot(_ name: String) {
    guard let out = ProcessInfo.processInfo.environment["OUT"] else { return }
    let kind = UIDevice.current.userInterfaceIdiom == .pad ? "iPad" : "iPhone"
    try? XCUIScreen.main.screenshot().image.jpegData(compressionQuality: 0.7)?.write(to: URL(fileURLWithPath: "\(out)/\(kind)-real-\(name).jpg"))
  }

  private func openApp(_ screen: String) -> XCUIApplication {
    let app = XCUIApplication()
    app.launchArguments = ["-screen", screen]
    app.launch()
    XCTAssert(app.wait(for: .runningForeground, timeout: 20))
    sleep(8) // the setlist is made, and stored for the widgets a second later
    return app
  }

  func testAPlayingSetlistIsALiveActivityAndEndsWithEnd() {
    let app = openApp("widgets-play")
    shot("playing")
    XCUIDevice.shared.press(.home)
    sleep(3)
    shot("island")
    XCUIDevice.shared.perform(NSSelectorFromString("pressLockButton"))
    sleep(2)
    XCUIDevice.shared.press(.home)
    sleep(3)
    shot("lock")
    app.activate()
    XCTAssert(app.wait(for: .runningForeground, timeout: 10))
    app.buttons["End the setlist"].firstMatch.tap()
    sleep(2)
    XCUIDevice.shared.press(.home)
    sleep(3)
    shot("ended")
  }

  func testAWidgetOnTheHomeScreenOpensItsSetlist() {
    let app = openApp("widgets-fill")
    XCUIDevice.shared.press(.home)
    sleep(2)
    home.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.62)).press(forDuration: 2.5)
    sleep(1)
    shot("edit")
    home.buttons["Edit"].firstMatch.tap()
    home.buttons["Add Widget"].firstMatch.tap()
    let search = home.searchFields.firstMatch
    XCTAssert(search.waitForExistence(timeout: 10))
    search.tap()
    search.typeText("TonePair")
    sleep(3)
    shot("search")
    print(home.debugDescription)
    home.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH 'TonePair'")).allElementsBoundByIndex.last?.tap()
    sleep(3)
    shot("gallery")
    print(home.debugDescription)
    home.buttons.matching(NSPredicate(format: "label CONTAINS 'Add Widget'")).firstMatch.tap()
    sleep(2)
    XCUIDevice.shared.press(.home)
    sleep(4)
    shot("home")
    let widget = home.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'Friday rehearsal'")).firstMatch
    XCTAssert(widget.waitForExistence(timeout: 10))
    widget.tap()
    XCTAssert(app.wait(for: .runningForeground, timeout: 10))
    XCTAssert(app.navigationBars["Friday rehearsal"].waitForExistence(timeout: 10))
    shot("opened")
  }
}
