// The container the app and its widgets share on this device.

import Foundation

enum Shared {
  /// The name comes from the project (TonePairGroup in Info.plist), because it follows the bundle identifier. Nil when the app was signed
  /// without the group: then the widgets stay empty and the app works as always.
  static let folder: URL? = (Bundle.main.object(forInfoDictionaryKey: "TonePairGroup") as? String)
    .flatMap { FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: $0) }
}
