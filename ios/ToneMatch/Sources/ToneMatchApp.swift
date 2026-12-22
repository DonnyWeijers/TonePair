// ToneMatch for iPhone and iPad: the ToneMatch page in a web view, with a native connection bar and screen above it
// (ConnectionView.swift).
// Two builds from one source (project.yml): the App Store build is the page alone (Kemper over CoreMIDI); the
// sideload build (compilation condition FX100) adds the FX100 link over ExternalAccessory and a diagnostics tab.

import SwiftUI

@main
struct ToneMatchApp: App {
  @StateObject private var log: AppLog
  private let crashes: CrashLog
  @StateObject private var connection = ConnectionModel()
  #if FX100
    @StateObject private var link: AccessoryLink
  #endif

  init() {
    let log = AppLog()
    _log = StateObject(wrappedValue: log)
    crashes = CrashLog(log: log)
    #if FX100
      _link = StateObject(wrappedValue: AccessoryLink(log: log))
    #endif
  }

  var body: some Scene {
    WindowGroup {
      #if FX100
        TabView {
          VStack(spacing: 0) {
            ConnectionBar(model: connection)
            PageView(log: log, connection: connection, link: link)
              .ignoresSafeArea(edges: .bottom)
          }
          .tabItem { Label("TonePair", systemImage: "guitars") }
          DiagnosticsView()
            .tabItem { Label("FX100-test", systemImage: "stethoscope") }
        }
        .environmentObject(link)
        .environmentObject(log)
      #else
        VStack(spacing: 0) {
          ConnectionBar(model: connection)
          PageView(log: log, connection: connection)
            .ignoresSafeArea(edges: .bottom)
        }
      #endif
    }
  }
}
