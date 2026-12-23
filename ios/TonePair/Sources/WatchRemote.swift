// The iPhone's side of the Watch app: tells the Watch which setlist plays and takes its presses. Every press goes to the script
// (src/native/core.ts, "remote"), which steps or sends with its own checks. Nothing here waits for a better moment.

import UIKit
import TonePairCore
import TonePairRemote
import WatchConnectivity

@MainActor
final class WatchRemote: NSObject, WCSessionDelegate {
  static let shared = WatchRemote()
  weak var model: AppModel?
  private lazy var host = RemoteHost { [weak self] in self?.press($0) ?? (false, "") }

  /// At the start of the app, before there is a screen: a message of the Watch can start the app in the background.
  func start() {
    guard WCSession.isSupported() else { return } // an iPad
    let center = NotificationCenter.default
    for (name, open) in [(UIApplication.didBecomeActiveNotification, true), (UIApplication.didEnterBackgroundNotification, false)] {
      center.addObserver(forName: name, object: nil, queue: .main) { [weak self] _ in
        MainActor.assumeIsolated { self?.tell(self?.host.change(open: open)) }
      }
    }
    WCSession.default.delegate = self
    WCSession.default.activate()
  }

  func show(_ playing: RemoteState.Playing?) { tell(host.change(playing: playing)) }

  private func tell(_ message: Data?) {
    let session = WCSession.default
    // out of reach: the Watch asks when it is back
    guard let message, WCSession.isSupported(), session.activationState == .activated, session.isReachable else { return }
    session.sendMessageData(message, replyHandler: nil, errorHandler: nil)
  }

  private func press(_ request: RemoteRequest) -> (ok: Bool, text: String) {
    guard let model, model.phase == .ready else { return (false, "") }
    let sheet = Share.depth() > (model.playing ? 1 : 0) || model.firstRun
    let answer = model.now(
      ShortcutAnswer.self, "remote",
      ["what": request.what.rawValue, "id": request.id, "at": request.at, "title": request.title, "auto": request.auto, "sheet": sheet])
    return (answer?.ok ?? false, answer?.text ?? "")
  }

  nonisolated func session(_ session: WCSession, didReceiveMessageData data: Data, replyHandler: @escaping (Data) -> Void) {
    nonisolated(unsafe) let reply = replyHandler
    DispatchQueue.main.async { MainActor.assumeIsolated { reply(self.host.answer(data) ?? Data()) } }
  }
  nonisolated func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {}
  nonisolated func sessionDidBecomeInactive(_ session: WCSession) {}
  /// The player changed to another Watch.
  nonisolated func sessionDidDeactivate(_ session: WCSession) { session.activate() }
}
