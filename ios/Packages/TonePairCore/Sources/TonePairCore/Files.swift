// The app's data: one JSON file per value, with the names and shapes the website keeps in its local storage
// (docs/native-app.md, "Data").

import Foundation

public final class Files {
  private let folder: URL
  private var values: [String: String] = [:]
  /// Values whose file could not be written: the next write tries again, also with the same value.
  private var failed: Set<String> = []

  /// Reads what is there. The folder is made when it is missing.
  public init(folder: URL) throws {
    self.folder = folder
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    for file in try FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil) where file.pathExtension == "json" {
      values[file.deletingPathExtension().lastPathComponent] = String(decoding: try Data(contentsOf: file), as: UTF8.self)
    }
  }

  public func read(_ key: String) -> String? { values[key] }

  /// Stores a value, or removes it (nil). When that fails the app goes on with the new value and the file keeps the old one.
  public func write(_ key: String, _ json: String?) throws {
    guard values[key] != json || failed.contains(key) else { return }
    values[key] = json
    failed.insert(key)
    let file = url(key)
    if let json {
      try Data(json.utf8).write(to: file, options: .atomic)
    } else if FileManager.default.fileExists(atPath: file.path) {
      try FileManager.default.removeItem(at: file)
    }
    failed.remove(key)
  }

  /// What the file holds, past the copy in memory.
  func stored(_ key: String) -> String? { (try? Data(contentsOf: url(key))).map { String(decoding: $0, as: UTF8.self) } }

  private func url(_ key: String) -> URL {
    folder.appendingPathComponent(String(key.filter { $0.isASCII && ($0.isLetter || $0.isNumber) }) + ".json")
  }
}
