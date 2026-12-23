// swift-tools-version:6.0
// Runs the logic of TonePair (dist/core.js, from the website's TypeScript) in JavaScriptCore and keeps its data. No UIKit, no
// SwiftUI: it builds and is tested on Linux too, where JavaScriptCore comes from WebKitGTK (libjavascriptcoregtk-4.1-dev).
import PackageDescription

var targets: [Target] = []
var engine: [Target.Dependency] = []
#if os(Linux)
  targets.append(.systemLibrary(name: "CJSC", pkgConfig: "javascriptcoregtk-4.1"))
  engine.append("CJSC")
#endif
targets += [
  .target(name: "TonePairCore", dependencies: engine),
  // What the widgets show. Apart, so the widget extension has nothing of the engine: it can't send.
  .target(name: "TonePairWidgetData"),
  // What the Watch and the iPhone say to each other. Apart, so the Watch app has nothing of the engine: it only asks.
  .target(name: "TonePairRemote"),
  .testTarget(name: "TonePairCoreTests", dependencies: ["TonePairCore", "TonePairWidgetData", "TonePairRemote"]),
]

let package = Package(
  name: "TonePairCore",
  platforms: [.iOS(.v18), .macOS(.v15), .watchOS(.v11)],
  products: [
    .library(name: "TonePairCore", targets: ["TonePairCore"]),
    .library(name: "TonePairWidgetData", targets: ["TonePairWidgetData"]),
    .library(name: "TonePairRemote", targets: ["TonePairRemote"]),
  ],
  targets: targets,
  swiftLanguageModes: [.v5]
)
