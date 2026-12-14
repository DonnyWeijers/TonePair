// ToneMatch for iPhone and iPad: the ToneMatch page in a web view.
// Two builds from one source (project.yml): the App Store build is the page alone (Kemper over CoreMIDI); the
// sideload build (compilation condition FX100) adds the FX100 link over ExternalAccessory and a diagnostics tab.

import SwiftUI

@main
struct ToneMatchApp: App {
  @StateObject private var log: AppLog
  #if FX100
    @StateObject private var link: AccessoryLink
  #endif

  init() {
    let log = AppLog()
    _log = StateObject(wrappedValue: log)
    #if FX100
      _link = StateObject(wrappedValue: AccessoryLink(log: log))
    #endif
  }

  var body: some Scene {
    WindowGroup {
      #if FX100
        TabView {
          PageView(log: log, link: link)
            .ignoresSafeArea(edges: .bottom)
            .tabItem { Label("ToneMatch", systemImage: "guitars") }
          DiagnosticsView()
            .tabItem { Label("FX100-test", systemImage: "stethoscope") }
        }
        .environmentObject(link)
        .environmentObject(log)
      #else
        PageView(log: log)
          .ignoresSafeArea(edges: .bottom)
      #endif
    }
  }
}
