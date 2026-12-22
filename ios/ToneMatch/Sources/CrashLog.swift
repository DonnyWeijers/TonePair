// Crashes of earlier runs, from MetricKit: iOS hands them to the app itself after a restart. One line each goes in the
// app log, so a problem report made in the page can show it. Nothing is sent. The full crash report, with its stack,
// stays with iOS (App Store Connect gets it only from people who share analytics with developers).

import Foundation
import MetricKit

final class CrashLog: NSObject, MXMetricManagerSubscriber {
  private let log: AppLog

  init(log: AppLog) {
    self.log = log
    super.init()
    MXMetricManager.shared.add(self)
  }

  deinit { MXMetricManager.shared.remove(self) }

  func didReceive(_ payloads: [MXDiagnosticPayload]) {
    let found = payloads.flatMap { payload in
      (payload.crashDiagnostics ?? []).map { crash in
        crashLine(
          version: crash.applicationVersion, build: crash.metaData.applicationBuildVersion, system: crash.metaData.osVersion,
          exception: crash.exceptionType?.intValue, signal: crash.signal?.intValue, reason: crash.terminationReason)
      }
    }
    DispatchQueue.main.async { [log] in found.forEach(log.add) }
  }
}
