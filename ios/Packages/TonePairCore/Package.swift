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
  .testTarget(name: "TonePairCoreTests", dependencies: ["TonePairCore", "TonePairWidgetData"]),
]

let package = Package(
  name: "TonePairCore",
  platforms: [.iOS(.v18), .macOS(.v15)],
  products: [
    .library(name: "TonePairCore", targets: ["TonePairCore"]),
    .library(name: "TonePairWidgetData", targets: ["TonePairWidgetData"]),
  ],
  targets: targets,
  swiftLanguageModes: [.v5]
)
