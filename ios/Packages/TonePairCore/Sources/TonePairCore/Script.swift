// One script in JavaScriptCore, through its C interface: the same on iOS and, for the tests, on Linux. Texts go in and out,
// nothing else.

import Foundation

#if canImport(CJSC)
  import CJSC
#else
  import JavaScriptCore
#endif

struct ScriptError: LocalizedError {
  let text: String
  var errorDescription: String? { text }
}

/// Used on the main thread only.
final class Script {
  /// What the script asks: `__native(op, a, b)`.
  typealias Native = (_ op: String, _ a: String, _ b: String?) -> String?

  private let context: JSGlobalContextRef
  private let native: Native
  /// The script a call from JavaScript belongs to: a C function can't hold it.
  nonisolated(unsafe) private static var running: [JSGlobalContextRef: Unowned] = [:]
  private struct Unowned { unowned let script: Script }

  init(native: @escaping Native) {
    context = JSGlobalContextCreate(nil)
    self.native = native
    Self.running[context] = Unowned(script: self)
    let name = JSStringCreateWithUTF8CString("__native")
    defer { JSStringRelease(name) }
    let function = JSObjectMakeFunctionWithCallback(context, name) { context, _, _, count, arguments, _ in
      guard let context, let global = JSContextGetGlobalContext(context), let me = Script.running[global]?.script else { return nil }
      func text(_ i: Int) -> String? {
        guard i < count, let value = arguments?[i], !JSValueIsNull(context, value), !JSValueIsUndefined(context, value) else { return nil }
        return me.text(value)
      }
      guard let answer = me.native(text(0) ?? "", text(1) ?? "", text(2)) else { return JSValueMakeUndefined(context) }
      return me.value(answer)
    }
    JSObjectSetProperty(context, JSContextGetGlobalObject(context), name, function, 0, nil)
  }

  deinit {
    Self.running[context] = nil
    JSGlobalContextRelease(context)
  }

  @discardableResult
  func run(_ source: String) throws -> String? {
    let js = JSStringCreateWithUTF8CString(source)
    defer { JSStringRelease(js) }
    var thrown: JSValueRef?
    let result = JSEvaluateScript(context, js, nil, nil, 1, &thrown)
    return try answer(result, thrown)
  }

  /// Calls a global function.
  @discardableResult
  func call(_ function: String, _ arguments: [String]) throws -> String? {
    let name = JSStringCreateWithUTF8CString(function)
    defer { JSStringRelease(name) }
    var thrown: JSValueRef?
    guard let property = JSObjectGetProperty(context, JSContextGetGlobalObject(context), name, &thrown),
      let object = JSValueToObject(context, property, nil)
    else { throw ScriptError(text: "\(function) is missing") }
    // the array is out of sight of the garbage collector
    let values = arguments.map { text -> JSValueRef? in
      let value = value(text)
      JSValueProtect(context, value)
      return value
    }
    defer { for value in values { JSValueUnprotect(context, value) } }
    let result = JSObjectCallAsFunction(context, object, nil, values.count, values, &thrown)
    return try answer(result, thrown)
  }

  private func answer(_ result: JSValueRef?, _ thrown: JSValueRef?) throws -> String? {
    if let thrown { throw ScriptError(text: text(thrown) ?? "Script error") }
    guard let result, !JSValueIsUndefined(context, result), !JSValueIsNull(context, result) else { return nil }
    return text(result)
  }

  /// In UTF-16, as JavaScript has it: a text with a zero or half an emoji stays whole.
  private func value(_ text: String) -> JSValueRef {
    let units = Array(text.utf16)
    let js = JSStringCreateWithCharacters(units, units.count)
    defer { JSStringRelease(js) }
    return JSValueMakeString(context, js)
  }

  private func text(_ value: JSValueRef) -> String? {
    guard let js = JSValueToStringCopy(context, value, nil) else { return nil }
    defer { JSStringRelease(js) }
    return String(utf16CodeUnits: JSStringGetCharactersPtr(js), count: JSStringGetLength(js))
  }
}
