// The app's own log: accessory and MIDI events, for the Bluetooth log in "Your device" and the problem report. Main thread only.

import Combine
import Foundation

final class AppLog: ObservableObject {
  @Published private(set) var lines: [String] = []

  func add(_ text: String) {
    let t = Date().formatted(date: .omitted, time: .standard)
    lines.append("\(t)  \(text)")
    if lines.count > 400 { lines.removeFirst(lines.count - 400) }
  }

  var text: String { lines.joined(separator: "\n") }
}
