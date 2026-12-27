// Bytes on their way to the FX100 while its stream has no room (AccessoryLink.swift). Foundation only, so ios/Tests can
// check it with a fake stream.

import Foundation

struct WriteQueue {
  /// The page waits for the FX100's acknowledgement after a few hundred bytes, so this much only waits when the FX100
  /// stopped reading.
  static let limit = 64 * 1024

  private(set) var pending = Data()

  /// False, and nothing is kept, when it would hold more than the limit.
  mutating func add(_ d: Data) -> Bool {
    guard pending.count + d.count <= Self.limit else { return false }
    pending.append(d)
    return true
  }

  /// Writes what fits, in order. `write` is OutputStream.write: the number of bytes taken, 0 when full, -1 on an error.
  /// False on an error; the rest stays queued otherwise.
  mutating func flush(hasSpace: () -> Bool, write: (UnsafePointer<UInt8>, Int) -> Int) -> Bool {
    while !pending.isEmpty && hasSpace() {
      let n = pending.withUnsafeBytes { buf in write(buf.bindMemory(to: UInt8.self).baseAddress!, buf.count) }
      if n < 0 { return false }
      if n == 0 { break }
      pending = Data(pending.dropFirst(n))
    }
    return true
  }
}
