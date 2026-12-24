// The app's logic: runs the script, gives it its clock, its storage and the devices, and takes the views it makes.

import Foundation

/// What the script needs from the app (src/native/platform.ts).
public struct EngineSetup {
  public var version: String
  /// For a problem report: the app's version and the system.
  public var app: String
  public var system: String
  /// "nl" or "en".
  public var language: String
  public var hears: Bool
  /// Only in the sideload build.
  public var fx100: Bool

  public init(version: String, app: String, system: String, language: String, hears: Bool, fx100: Bool) {
    (self.version, self.app, self.system) = (version, app, system)
    (self.language, self.hears, self.fx100) = (language, hears, fx100)
  }
}

/// The texts the player's devices share: iCloud's key-value store. What goes in it is decided in the script (src/native/cloud.ts).
@MainActor
public protocol SharedStore: AnyObject {
  func read() -> [String: String]
  /// Nil removes a value.
  func write(_ changes: [String: String?])
  /// iOS names an iCloud account. When it does not, there can still be one.
  var signedIn: Bool { get }
}

@MainActor
public final class Engine {
  /// The answer to a question of the script: a JSON value, or an error whose text the player may see.
  public typealias Reply = (Result<Any, Error>) -> Void

  /// A question that takes time. Channels: "app", "midi", "serial", with the messages of the two shims.
  public var ask: (_ channel: String, _ message: [String: Any], _ reply: @escaping Reply) -> Void = { $2(.failure(ScriptError(text: "Not available"))) }
  /// A view changed: its section and its JSON.
  public var show: (_ section: String, _ json: Data) -> Void = { _, _ in }
  public var isOnline: () -> Bool = { true }
  public var log: (String) -> Void = { _ in }
  /// A value was not stored, for example because the disk is full.
  public var notStored: (String, Error) -> Void = { _, _ in }

  /// Nil in a build without iCloud: then the player sees nothing of it. Set it before `start`.
  public var cloud: SharedStore?

  private let files: Files
  private let setup: EngineSetup
  private var script: Script!
  private var count = 0
  /// Actions that answer later. An answer can come before anyone waits for it.
  private var waiting: [String: CheckedContinuation<String, Never>] = [:]
  private var early: [String: String] = [:]
  private var unwanted: Set<String> = []

  public init(files: Files, setup: EngineSetup) {
    self.files = files
    self.setup = setup
  }

  /// Loads the script. Set the callbacks first. Answers with what the screens need at the start.
  public func start(_ source: String) throws -> Data {
    script = Script { [weak self] op, a, b in
      MainActor.assumeIsolated { self?.native(op, a, b) }
    }
    try script.run(source)
    guard let boot = try script.call("TonePair", ["start"]) else { throw ScriptError(text: "The script did not start") }
    return Data(boot.utf8)
  }

  /// Does what the player asked. Nil when it is not possible now (a send runs) or went wrong.
  @discardableResult
  public func act(_ name: String, _ arguments: [String: Any] = [:]) async -> Data? {
    let call = begin(name, arguments)
    let answer: String
    if let now = call.answer ?? early.removeValue(forKey: call.id) {
      answer = now
    } else {
      answer = await withCheckedContinuation { waiting[call.id] = $0 }
    }
    return answer == "null" ? nil : Data(answer.utf8)
  }

  /// The same for an action that answers at once, such as turning a knob: the views are out when it returns.
  @discardableResult
  public func now(_ name: String, _ arguments: [String: Any] = [:]) -> Data? {
    let call = begin(name, arguments)
    if call.answer == nil, early.removeValue(forKey: call.id) == nil { unwanted.insert(call.id) }
    guard let answer = call.answer, answer != "null" else { return nil }
    return Data(answer.utf8)
  }

  private func begin(_ name: String, _ arguments: [String: Any]) -> (id: String, answer: String?) {
    count += 1
    let id = String(count)
    do {
      return (id, try script.call("TonePair", ["act", name, Self.json(arguments), id]))
    } catch {
      log("\(name): \(error.localizedDescription)")
      return (id, "null")
    }
  }

  /// Once a second while the app is open.
  public func tick() { tell("tick") }
  public func midiPorts(_ ports: [String: [[String: String]]]) { tell("midiPorts", Self.json(ports)) }
  public func midiIn(_ id: String, _ message: Data) { tell("midiIn", id, message.base64EncodedString()) }
  public func serialReceived(_ data: Data) { tell("serialRx", data.base64EncodedString()) }
  /// What the open sound input heard, and what happened to it.
  public func heard(_ frames: [Frame]) {
    guard let list = try? JSONEncoder().encode(frames) else { return }
    tell("frames", String(decoding: list, as: UTF8.self))
  }
  public func inputChanged(_ name: String) { tell("input", name) }
  public func inputLost(_ why: String) { tell("inputLost", why) }
  public func serialClosed() { tell("serialClosed") }

  private func tell(_ arguments: String...) {
    guard script != nil else { return }
    do { try script.call("TonePair", arguments) } catch { log("\(arguments[0]): \(error.localizedDescription)") }
  }

  private func native(_ op: String, _ a: String, _ b: String?) -> String? {
    switch op {
    case "config":
      return Self.json([
        "version": setup.version, "app": setup.app, "system": setup.system, "language": setup.language, "hears": setup.hears,
        "fx100": setup.fx100, "cloud": cloud != nil,
      ])
    case "read": return files.read(a)
    case "write":
      do { try files.write(a, b) } catch {
        log("Not stored: \(a): \(error.localizedDescription)")
        notStored(a, error)
      }
    case "cloudRead": return Self.json(cloud?.read() ?? [:])
    case "cloudWrite":
      guard let changes = (try? JSONSerialization.jsonObject(with: Data(a.utf8))) as? [String: Any] else { return nil }
      cloud?.write(changes.mapValues { $0 as? String })
    case "cloudUser": return cloud?.signedIn == true ? "yes" : ""
    case "show": show(a, Data((b ?? "null").utf8))
    case "log": log(a)
    case "online": return isOnline() ? "yes" : ""
    case "timer":
      let ms = min(max(Double(b ?? "") ?? 0, 0), 86_400_000)
      DispatchQueue.main.asyncAfter(deadline: .now() + ms / 1000) { [weak self] in
        MainActor.assumeIsolated { self?.tell("fire", a) }
      }
    case "ask": question(a, b ?? "")
    case "answer":
      if let waiter = waiting.removeValue(forKey: a) { waiter.resume(returning: b ?? "null") }
      else if unwanted.remove(a) == nil { early[a] = b ?? "null" } // within the call that asked: nobody waits yet
    default: log("Unknown: \(op)")
    }
    return nil
  }

  private func question(_ id: String, _ json: String) {
    let body = (try? JSONSerialization.jsonObject(with: Data(json.utf8))) as? [String: Any]
    ask(body?["channel"] as? String ?? "", body?["message"] as? [String: Any] ?? [:]) { [weak self] result in
      // never into the script while it is still asking
      DispatchQueue.main.async {
        MainActor.assumeIsolated {
          switch result {
          case .success(let value): self?.tell("reply", id, "ok", Self.json(value))
          case .failure(let error): self?.tell("reply", id, "error", error.localizedDescription)
          }
        }
      }
    }
  }

  private static func json(_ value: Any) -> String {
    guard let data = try? JSONSerialization.data(withJSONObject: value, options: [.fragmentsAllowed]) else { return "null" }
    return String(decoding: data, as: UTF8.self)
  }
}
