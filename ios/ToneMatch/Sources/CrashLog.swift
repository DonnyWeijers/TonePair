// Crashes of earlier runs, from MetricKit: iOS hands them to the app itself after a restart. One line each goes in the
// app log, so a problem report made in the page can show it. Nothing is sent. The full crash report, with its stack,
// stays with iOS (App Store Connect gets it only from people who share analytics with developers).

import Foundation
import MetricKit

final class CrashLog: NSObject, MXMetricManagerSubscriber {
  private let log: AppLog
  /// Lines that are in the log already: a crash can be among the past ones and be handed over too.
  private var seen: Set<String> = []

  init(log: AppLog) {
    self.log = log
    super.init()
    MXMetricManager.shared.add(self)
    // iOS hands a crash over once; after another restart it is only among the past ones
    note(MXMetricManager.shared.pastDiagnosticPayloads)
  }

  deinit { MXMetricManager.shared.remove(self) }

  func didReceive(_ payloads: [MXDiagnosticPayload]) { note(payloads) }

  private func note(_ payloads: [MXDiagnosticPayload]) {
    let found = payloads.flatMap { payload in
      (payload.crashDiagnostics ?? []).map { crash in
        crashLine(
          day: payload.timeStampEnd.formatted(.iso8601.year().month().day()),
          version: crash.applicationVersion, build: crash.metaData.applicationBuildVersion, system: crash.metaData.osVersion,
          exception: crash.exceptionType?.intValue, signal: crash.signal?.intValue, reason: crash.terminationReason)
      }
    }
    DispatchQueue.main.async { [self] in
      for line in found where seen.insert(line).inserted { log.add(line) }
    }
  }
}
