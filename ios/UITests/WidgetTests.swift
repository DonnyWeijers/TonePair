// The widgets where the player sees them: on the Home Screen, on the Lock Screen and in Control Centre of a simulator. Each step leaves a
// screenshot in the folder OUT, which someone looks at.

import XCTest

@MainActor
final class WidgetTests: XCTestCase {
  private let home = XCUIApplication(bundleIdentifier: "com.apple.springboard")

  override func setUp() async throws { continueAfterFailure = false }
  override func tearDown() async throws { if testRun?.failureCount ?? 0 > 0 { shot("failed") } }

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
    let allow = home.buttons["Allow"].firstMatch // iOS asks this the first time
    if allow.waitForExistence(timeout: 5) { allow.tap() }
    sleep(2)
    shot("lock")
    // the app can be in front of nothing but the Lock Screen: then a tap on its buttons lands there
    home.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.99)).press(forDuration: 0.05, thenDragTo: home.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.2)))
    sleep(2)
    app.activate()
    XCTAssert(app.wait(for: .runningForeground, timeout: 10))
    let end = app.navigationBars.buttons["End the setlist"].firstMatch
    XCTAssert(end.waitForExistence(timeout: 10))
    shot("back")
    end.tap()
    XCTAssert(end.waitForNonExistence(timeout: 5))
    let shown = home.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'Song 3 of 7'")).firstMatch
    XCUIDevice.shared.press(.home)
    let gone = shown.waitForNonExistence(timeout: 10)
    shot("ended")
    XCTAssert(gone, "The Live Activity stays after the setlist")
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
    // a new simulator can show a tip about typing in place of the keyboard: until it is gone, nothing else takes a tap
    let tip = home.buttons["Continue"].firstMatch
    if tip.waitForExistence(timeout: 5) {
      tip.tap()
      XCTAssert(tip.waitForNonExistence(timeout: 5), "The keyboard tip stays")
    }
    search.typeText("TonePair")
    sleep(3)
    shot("search")
    home.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH 'TonePair'")).allElementsBoundByIndex.last?.tap()
    sleep(3)
    shot("gallery")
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
