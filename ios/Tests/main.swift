// Checks MIDIParser and SourceTable (Sources/MIDIParsing.swift), the helpers in Sources/AppText.swift (text, the page's
// connection state) and WriteQueue (Sources/WriteQueue.swift) without a device; no CoreMIDI needed. CI runs:
//   swiftc -swift-version 5 -o miditest ios/TonePairWeb/Sources/MIDIParsing.swift ios/TonePairWeb/Sources/AppText.swift \
//     ios/TonePairWeb/Sources/WriteQueue.swift ios/Tests/main.swift && ./miditest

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

// A source list change while a SysEx reply is half-way: the source that stays keeps its tag and its parser.
func same(_ name: String, _ ok: Bool) {
  print((ok ? "ok    " : "FAIL  ") + name)
  if !ok { failed += 1 }
}
let table = SourceTable<UInt32>()
let start = table.update([(source: 1, id: "in-11")])
same("first source connected", start.connect.map(\.source) == [1] && start.disconnect.isEmpty)
let kemperTag = start.connect[0].tag
let half = table.entry(tag: kemperTag).map { feed($0.parser, [0xf0, 0x00, 0x20, 0x33, 0x00]) } ?? [[0xff]]
let plugged = table.update([(source: 1, id: "in-11"), (source: 2, id: "in-22")])
same("new source: only it is connected", plugged.connect.map(\.source) == [2] && plugged.disconnect.isEmpty)
same("kept source keeps its tag", table.entry(tag: kemperTag)?.id == "in-11")
let rest = table.entry(tag: kemperTag).map { feed($0.parser, [0x00, 0x03, 0xf7]) } ?? []
check("SysEx survives a reconnect: nothing yet", half, [])
check("SysEx survives a reconnect", rest, [[0xf0, 0x00, 0x20, 0x33, 0x00, 0x00, 0x03, 0xf7]])
let unplugged = table.update([(source: 2, id: "in-22")])
same("removed source disconnected", unplugged.disconnect == [1] && unplugged.connect.isEmpty)
same("its tag is gone", table.entry(tag: kemperTag) == nil && table.count == 1)
let renamed = table.update([(source: 2, id: "in-ref2")])
same("changed id: reconnected with a new tag", renamed.disconnect == [2] && renamed.connect.map(\.source) == [2])

func same(_ name: String, _ got: String?, _ want: String?) {
  if got == want {
    print("ok    \(name)")
  } else {
    print("FAIL  \(name): got \(got ?? "nil"), want \(want ?? "nil")")
    failed += 1
  }
}

same(
  "crash in one line",
  crashLine(day: "2026-12-22", version: "1.0.0", build: "7", system: "iPhone OS 26.1", exception: 1, signal: 11, reason: "Namespace SIGNAL, Code 11"),
  "Eerdere crash (gemeld 2026-12-22): versie 1.0.0 (7), iPhone OS 26.1: exception 1, signaal 11, Namespace SIGNAL, Code 11")
same(
  "crash without details", crashLine(day: "2026-12-22", version: "1.0.0", build: "7", system: "iPhone OS 26.1", exception: nil, signal: nil, reason: ""),
  "Eerdere crash (gemeld 2026-12-22): versie 1.0.0 (7), iPhone OS 26.1")
same(
  "report: no raw bytes of the link", reportLines(["14:02:11  Sessie geopend", "14:02:11  → 3 B: 49 41 50 | IAP", "14:02:12  ← 1 B: 00 | ."]).joined(separator: "|"),
  "14:02:11  Sessie geopend")
same("Kemper port: no name in the log", logPortName("Kemper Profiler Stage MIDI"), "Kemper-poort")
same("renamed Kemper port: no personal suffix", logPortName("Kemper - Jane Doe"), "Kemper-poort")
same("other port", logPortName("Jane's MacBook Network Session"), "andere poort")
same(
  "iTunes URL: space, plus and accents encoded like encodeURIComponent",
  itunesSearchURL(term: "+44 Beyoncé & Co")?.absoluteString,
  "https://itunes.apple.com/search?entity=song&limit=8&term=%2B44%20Beyonc%C3%A9%20%26%20Co")
same("iTunes URL: overlong term refused", itunesSearchURL(term: String(repeating: "a", count: 201))?.absoluteString, nil)

let pageState: [String: Any] = [
  "device": "kemper",
  "devices": [["id": "kemper", "name": "Kemper Profiler Stage"], ["id": "fx100", "name": "Line 6 AMPLIFi FX100"], ["bad": 1]] as [[String: Any]],
  "status": "Verbonden. Kies de Kemper-uitgang.", "kind": "ok", "connect": NSNull(), "target": "Clean Rig",
  "targetReady": true, "demo": ["on": false, "available": true],
]
let conn = PageConnection(pageState)
same("connection state: device", conn?.device, "kemper")
same("connection state: devices without a name are dropped", conn?.devices.map(\.id).joined(separator: ","), "kemper,fx100")
same("connection state: kind", conn?.kind.rawValue, "ok")
same("connection state: no connect button", conn?.connect, nil)
same("connection state: demo available", conn.map { "\($0.demoOn) \($0.demoAvailable)" }, "false true")
same("connection state: unknown kind is neutral", PageConnection(pageState.merging(["kind": "x"]) { $1 })?.kind.rawValue, "")
same("connection bar: the rig once it is known", conn?.line, "Clean Rig")
same(
  "connection bar: the status while no rig is known",
  PageConnection(pageState.merging(["targetReady": false, "target": "Geen rig gekozen", "status": "MIDI geweigerd."]) { $1 })?.line,
  "MIDI geweigerd.")
let withRigs = pageState.merging([
  "link": "target", "busy": true, "more": true, "targetId": "9:9",
  "steps": [["title": "Plug in", "body": "USB"], ["title": "Tap Connect"], ["body": "no title"], ["title": "Pick the rig", "body": ""]] as [[String: Any]],
  "help": ["Switch it on."],
  "targets": [["id": "current", "label": "Current rig"], ["id": "0:3", "label": "Rig 3"], ["id": "", "label": "none"]] as [[String: Any]],
]) { $1 }
let rigs = PageConnection(withRigs)
same("connection state: steps without a title are dropped", rigs?.steps.map(\.title).joined(separator: ","), "Plug in,Tap Connect,Pick the rig")
same("connection steps: connected, only the rig is left", rigs.map { "\($0.stepNow) \($0.showsSteps)" }, "2 true")
same("connection state: rigs", rigs?.targets.map(\.id).joined(separator: ","), "current,0:3")
same("connection state: an unknown rig is no choice", rigs?.targetId, "")
same("connection state: busy, more, help", rigs.map { "\($0.busy) \($0.more) \($0.showsHelp)" }, "true true true")
same("connection state: no demo once connected", rigs.map { "\($0.showsDemo)" }, "false")
let ready = PageConnection(withRigs.merging(["link": "ready", "targetId": "0:3"]) { $1 })
same("connection bar: the chosen rig before the first send", PageConnection(withRigs.merging(["link": "ready", "targetReady": false]) { $1 })?.line, "Clean Rig")
same(
  "connection bar: an error before the rig",
  PageConnection(withRigs.merging(["link": "ready", "targetReady": false, "kind": "err", "status": "No answer"]) { $1 })?.line, "No answer")
same("connection steps: all done", ready.map { "\($0.stepNow) \($0.showsSteps) \($0.targetId)" }, "3 false 0:3")
same("connection state: an unknown link shows no steps", conn.map { "\($0.link.rawValue) \($0.showsSteps) \($0.showsHelp)" }, "none false false")
same("connection state: not a state", PageConnection(["op": "connection"]).map { _ in "state" }, nil)
same(
  "connection action: JSON argument",
  connectionScript(["op": "device", "id": "fx100\"); alert(1); (\""]),
  "window.TonePairNative && window.TonePairNative.connection({\"id\":\"fx100\\\"); alert(1); (\\\"\",\"op\":\"device\"})")

// The FX100 write path with a fake stream that takes `room` bytes at a time.
var sent: [UInt8] = []
var room = 3
func take(_ p: UnsafePointer<UInt8>, _ n: Int) -> Int {
  let k = min(n, room)
  sent += UnsafeBufferPointer(start: p, count: k)
  room -= k
  return k
}
var q = WriteQueue()
same("write queue: bytes accepted", q.add(Data([1, 2, 3, 4])) && q.add(Data([5])))
same("write queue: a full stream is no error", q.flush(hasSpace: { room > 0 }, write: take))
same("write queue: the rest waits", sent == [1, 2, 3] && q.pending == Data([4, 5]))
room = 9
same("write queue: the rest follows in order", q.flush(hasSpace: { room > 0 }, write: take) && sent == [1, 2, 3, 4, 5] && q.pending.isEmpty)
same("write queue: more than the limit is refused", !q.add(Data(count: WriteQueue.limit + 1)) && q.pending.isEmpty)
same("write queue: exactly the limit fits", q.add(Data(count: WriteQueue.limit)) && !q.add(Data([1])))
same("write queue: a stream error is reported", !q.flush(hasSpace: { true }, write: { _, _ in -1 }))

exit(failed == 0 ? 0 : 1)
