#!/bin/bash
# Checks the native app (2.0, docs/native-app.md) on a Mac: both apps compile, only the sideload app has the FX100 link, the update
# over 1.x keeps the player's data, and a debug build opens every main screen on an iPhone and an iPad.
# The owner's MacBook runs this first and a Mac of GitHub when that one gives no answer (ios.yml). A new target or screen goes in here.
# Usage: ios/mac-check.sh ; DERIVED = build folder, OUT = folder for the screenshots
set -euo pipefail
cd "$(dirname "$0")/.."
derived=${DERIVED:-$PWD/ios/build/native}
out=${OUT:-$PWD/ios/out/native}
mkdir -p "$out" "$derived"

npm ci
npm run build
npm run build:app
ios/setup.sh

build() { # scheme, configuration, destination, more settings
  local scheme=$1 config=$2 to=$3 log=$derived/build.log
  shift 3
  echo "Build $scheme, $config"
  # wholemodule: every compiler error at once
  if ! xcodebuild -project ios/TonePair.xcodeproj -scheme "$scheme" -configuration "$config" -destination "generic/platform=$to" \
    -derivedDataPath "$derived/$scheme" CODE_SIGNING_ALLOWED=NO "$@" -quiet build > "$log" 2>&1; then
    tail -n 60 "$log"
    echo "What the compiler says:"
    grep -E "^/[^ ]+: error:|^error:" "$log" | sort -u | head -80 || true
    exit 1
  fi
}

# Signed for this Mac only: without a signature the simulator gives the app and its widgets no shared folder.
here=(CODE_SIGNING_ALLOWED=YES CODE_SIGN_IDENTITY=-)
build TonePair Debug "iOS Simulator" ARCHS=arm64 SWIFT_COMPILATION_MODE=wholemodule "${here[@]}"
build TonePair Release iOS
build TonePairSideload Release iOS
store=$derived/TonePair/Build/Products/Release-iphoneos/TonePair.app
side=$derived/TonePairSideload/Build/Products/Release-iphoneos/TonePair.app
for app in "$store" "$side"; do
  plutil -lint "$app/PrivacyInfo.xcprivacy"
  for file in core.js storage.html PRIVACY.md NOTICE.md LICENSE SpaceGrotesk-Bold.ttf nl.lproj/Localizable.strings; do
    test -f "$app/$file" || { echo "Not in the app: $file" >&2; exit 1; }
  done
  # The widgets show stored texts: nothing in the extension can reach a device or run the script that does.
  widgets=$app/PlugIns/TonePairWidgets.appex
  for file in nl.lproj/Widgets.strings SpaceGrotesk-Bold.ttf JetBrainsMono-Medium.ttf; do
    test -f "$widgets/$file" || { echo "Not in the widgets: $file" >&2; exit 1; }
  done
  test ! -e "$widgets/core.js"
  if otool -L "$widgets/TonePairWidgets" | grep -E "JavaScriptCore|CoreMIDI|ExternalAccessory"; then
    echo "The widgets link something that can reach a device" >&2
    exit 1
  fi
  test "$(plutil -extract CFBundleShortVersionString raw "$widgets/Info.plist")" = "$(plutil -extract CFBundleShortVersionString raw "$app/Info.plist")"
done
if plutil -extract UISupportedExternalAccessoryProtocols json -o - "$store/Info.plist" > /dev/null 2>&1 ||
  otool -L "$store/TonePair" | grep -q ExternalAccessory; then
  echo "The App Store app has the FX100 link" >&2
  exit 1
fi
test "$(plutil -extract UISupportedExternalAccessoryProtocols.0 raw "$side/Info.plist")" = com.line6.bt
otool -L "$side/TonePair" | grep ExternalAccessory

build TonePairWeb Debug "iOS Simulator" ARCHS=arm64
new=$derived/TonePair/Build/Products/Debug-iphonesimulator/TonePair.app
ios/update-test.sh "$derived/TonePairWeb/Build/Products/Debug-iphonesimulator/TonePairWeb.app" "$new" "$out"
ios/shots.sh "$new" "$out"

# The widgets on the Home Screen and the Live Activity, on an iPhone of its own
udid=$(xcrun simctl create "TonePair widgets" "$(xcrun simctl list devicetypes | grep -E '^iPhone 1[67] \(' | tail -1 | grep -oE 'com\.apple[^)]*')")
trap 'xcrun simctl shutdown "$udid" || true; xcrun simctl delete "$udid"' EXIT
xcrun simctl bootstatus "$udid" -b > /dev/null
echo "Test the widgets"
if ! TEST_RUNNER_OUT="$out" xcodebuild -project ios/TonePair.xcodeproj -scheme TonePairUITests -destination "id=$udid" \
  -derivedDataPath "$derived/TonePair" "${here[@]}" -quiet test > "$derived/uitest.log" 2>&1; then
  grep -E "error:|Failing tests|^\s+WidgetTests" "$derived/uitest.log" | sort -u | head -30
  cp "$derived/uitest.log" "$out/build.log"
  exit 1
fi
echo "The native app passed"
