// Checks MIDIParser (Sources/MIDIBridge.swift) on macOS, without a device. CI runs:
//   swiftc -swift-version 5 -o miditest ios/ToneMatch/Sources/MIDIBridge.swift ios/Tests/main.swift && ./miditest

import Foundation

var failed = 0

func feed(_ p: MIDIParser, _ bytes: [UInt8]) -> [[UInt8]] {
  bytes.withUnsafeBytes { p.feed($0) }.map { [UInt8]($0) }
}

func check(_ name: String, _ got: [[UInt8]], _ want: [[UInt8]]) {
  if got == want {
    print("ok    \(name)")
  } else {
    print("FAIL  \(name): got \(got), want \(want)")
    failed += 1
  }
}

check("note on", feed(MIDIParser(), [0x90, 60, 100]), [[0x90, 60, 100]])
check("program change", feed(MIDIParser(), [0xc0, 5]), [[0xc0, 5]])
check(
  "NRPN with running status", feed(MIDIParser(), [0xb0, 99, 10, 98, 4, 6, 1, 38, 2]),
  [[0xb0, 99, 10], [0xb0, 98, 4], [0xb0, 6, 1], [0xb0, 38, 2]])
check("clock and active sensing dropped", feed(MIDIParser(), [0xf8, 0x90, 1, 2, 0xfe]), [[0x90, 1, 2]])
check("real-time byte inside a message", feed(MIDIParser(), [0x90, 0xfa, 1, 2]), [[0xfa], [0x90, 1, 2]])
check("status byte ends an open SysEx", feed(MIDIParser(), [0xf0, 1, 2, 0x90, 3, 4]), [[0x90, 3, 4]])

// A Kemper rig-name reply split over two packets, with active sensing in between.
let p = MIDIParser()
let first = feed(p, [0xf0, 0x00, 0x20, 0x33, 0x00, 0x00, 0x03, 0x00, 0x00, 0x01])
let second = feed(p, [0x52, 0xfe, 0x69, 0x67, 0x00, 0xf7, 0x90, 1, 2])
check("SysEx across packets: nothing yet", first, [])
check(
  "SysEx across packets", second,
  [[0xf0, 0x00, 0x20, 0x33, 0x00, 0x00, 0x03, 0x00, 0x00, 0x01, 0x52, 0x69, 0x67, 0x00, 0xf7], [0x90, 1, 2]])

exit(failed == 0 ? 0 : 1)
