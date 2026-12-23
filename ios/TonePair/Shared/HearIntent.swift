// "Hear which song is playing" for Control Centre, the Lock Screen, the Action button and the Shortcuts app. It belongs to the app
// and to the widget extension, as iOS asks, and always runs in the app: the control itself never listens.

import AppIntents

enum HearPlace: String, AppEnum {
  case listening
  static let typeDisplayRepresentation = TypeDisplayRepresentation(name: LocalizedStringResource("Screen", table: "Widgets"))
  static let caseDisplayRepresentations: [HearPlace: DisplayRepresentation] = [
    .listening: DisplayRepresentation(title: LocalizedStringResource("Hear which song is playing", table: "Widgets"))
  ]
}

struct HearSongIntent: OpenIntent {
  static let title = LocalizedStringResource("Hear which song is playing", table: "Widgets")
  static let description = IntentDescription(LocalizedStringResource("Opens TonePair and listens for the song.", table: "Widgets"))

  @Parameter(title: LocalizedStringResource("Screen", table: "Widgets"), default: .listening)
  var target: HearPlace

  /// The app fills this in when it starts; in the extension it stays empty.
  @MainActor static var open: (() -> Void)?

  @MainActor
  func perform() async throws -> some IntentResult {
    Self.open?()
    return .result()
  }
}
