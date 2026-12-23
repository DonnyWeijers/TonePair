// The remote for a setlist that plays on the iPhone (docs/native-app.md). The iPhone holds the connection to the amp and does
// every send, with its own checks; the Watch shows how things are there and asks. It keeps nothing: no list of presses, no data.

import SwiftUI
import TonePairRemote
import WatchConnectivity
import WatchKit

@main
struct WatchApp: App {
  @State private var link = WatchLink()
  @Environment(\.scenePhase) private var phase

  var body: some Scene {
    WindowGroup {
      RemoteScreen(remote: link.remote)
        .tint(Theme.accent)
        .onChange(of: phase) { if phase == .active { Task { await link.remote.look() } } }
    }
  }
}

/// The remote over Watch Connectivity. Only messages that go now or fail: never the kinds iOS keeps for later (test/unit/watch.test.ts).
@MainActor
final class WatchLink: NSObject, WCSessionDelegate {
  let remote = Remote(ask: ask) { feel in
    switch feel {
    case .press: WKInterfaceDevice.current().play(.click)
    case .success: WKInterfaceDevice.current().play(.success)
    case .failure: WKInterfaceDevice.current().play(.failure)
    }
  }

  override init() {
    super.init()
    #if DEBUG
      if let screen = UserDefaults.standard.string(forKey: "screen") {
        remote.shot(screen)
        return
      }
    #endif
    WCSession.default.delegate = self
    WCSession.default.activate()
  }

  private static func ask(_ data: Data) async -> Data? {
    let session = WCSession.default
    guard session.activationState == .activated, session.isReachable else { return nil }
    return await withCheckedContinuation { done in
      session.sendMessageData(
        data, replyHandler: { @Sendable answer in done.resume(returning: answer) }, errorHandler: { @Sendable _ in done.resume(returning: nil) })
    }
  }

  nonisolated func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) { follow() }
  nonisolated func sessionReachabilityDidChange(_ session: WCSession) { follow() }
  nonisolated func session(_ session: WCSession, didReceiveMessageData data: Data) {
    DispatchQueue.main.async { MainActor.assumeIsolated { self.remote.receive(data) } }
  }

  private nonisolated func follow() {
    Task { @MainActor in await self.remote.setReachable(WCSession.default.activationState == .activated && WCSession.default.isReachable) }
  }
}
