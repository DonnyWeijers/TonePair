// TonePair for iPhone and iPad (2.0): SwiftUI screens over the logic of the website, which runs in JavaScriptCore
// (docs/native-app.md). The screens show views and call actions; they decide nothing about tones or devices.

import SwiftUI
import TonePairWidgetData

@main
struct TonePairApp: App {
  @State private var model: AppModel

  init() {
    Theme.setUp()
    let model = AppModel()
    _model = State(initialValue: model)
    WatchRemote.shared.model = model
    WatchRemote.shared.start()
    HearSongIntent.open = { model.openHearing() }
  }

  var body: some Scene {
    WindowGroup {
      RootView()
        .environment(model)
        .tint(Theme.accentText)
        .task { await model.start() }
        .onOpenURL { if let link = WidgetLink($0) { model.open(link) } }
    }
  }
}
