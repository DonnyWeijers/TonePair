#!/bin/bash
# Checks the native app (2.0, docs/native-app.md) on a Mac: both apps compile, only the sideload app has the FX100 link, the update
# over 1.x keeps the player's data, a debug build opens every main screen on an iPhone and an iPad, and the widgets and the Watch app work.
# The owner's MacBook runs this first and a Mac of GitHub when that one gives no answer (ios.yml). A new target or screen goes in here.
# Usage: ios/mac-check.sh ; DERIVED = build folder, OUT = folder for the screenshots ; ONLY="screen:tone watch" for a fix: a debug build and
# only these parts (scripts/ios-plan.mjs has the list; "store" = the App Store pictures), empty = everything but those, as before TestFlight ; GENTLE=1 on a Mac someone works on: half the cores, and no build next to a simulator
set -euo pipefail
cd "$(dirname "$0")/.."
derived=${DERIVED:-$PWD/ios/build/native}
out=${OUT:-$PWD/ios/out/native}
mkdir -p "$out" "$derived"
say() { echo "$(date +%T) (${SECONDS} s) $*"; }

say "$(sysctl -n machdep.cpu.brand_string), $(sysctl -n hw.ncpu) cores, $(($(sysctl -n hw.memsize) / 1073741824)) GB"
npm ci
npm run build &
page=$!
npm run build:app
wait $page
ios/setup.sh

lower=0
cores=$(sysctl -n hw.ncpu)
[[ -z "${GENTLE:-}" ]] || cores=$((cores / 2))
build() { # scheme, configuration, destination, more settings
  local scheme=$1 config=$2 to=$3 log
  shift 3
  log=$derived/$scheme-$config.log
  say "Build $scheme, $config"
  # A folder per configuration: two builds in one folder have to wait for each other. wholemodule: every compiler error at once
  if ! nice -n "$lower" xcodebuild -project ios/TonePair.xcodeproj -scheme "$scheme" -configuration "$config" -destination "generic/platform=$to" \
    -derivedDataPath "$derived/$scheme-$config" CODE_SIGNING_ALLOWED=NO "$@" -jobs "$cores" -quiet build > "$log" 2>&1; then
    tail -n 60 "$log"
    echo "What the compiler says:"
    grep -E "^/[^ ]+: error:|^error:" "$log" | sort -u | head -80 || true
    exit 1
  fi
  say "Built $scheme, $config"
}

# Signed for this Mac only: without a signature the simulator gives the app and its widgets no shared folder.
here=(ARCHS=arm64 SWIFT_COMPILATION_MODE=wholemodule CODE_SIGNING_ALLOWED=YES CODE_SIGN_IDENTITY=-)
build TonePair Debug "iOS Simulator" "${here[@]}"
new=$derived/app/TonePair.app # a copy: the widgets' test builds in that folder while the others install the app
rm -rf "$derived/app" "$derived"/{TonePair,TonePairSideload,TonePairWeb} # the last three: folders of an older version of this script
mkdir "$derived/app"
cp -R "$derived/TonePair-Debug/Build/Products/Debug-iphonesimulator/TonePair.app" "$new"

release() { # both apps as they go out, and what is in them
  local store side app file widgets watch key lower=5
  build TonePair Release iOS
  build TonePairSideload Release iOS
  store=$derived/TonePair-Release/Build/Products/Release-iphoneos/TonePair.app
  side=$derived/TonePairSideload-Release/Build/Products/Release-iphoneos/TonePair.app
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
    test ! -e "$widgets/core.js" || { echo "The widgets have the script" >&2; exit 1; }
    if otool -L "$widgets/TonePairWidgets" | grep -E "JavaScriptCore|CoreMIDI|ExternalAccessory"; then
      echo "The widgets link something that can reach a device" >&2
      exit 1
    fi
    test "$(plutil -extract CFBundleShortVersionString raw "$widgets/Info.plist")" = "$(plutil -extract CFBundleShortVersionString raw "$app/Info.plist")"
    # The Watch app asks the iPhone app and has nothing of its own to send with
    watch=$app/Watch/TonePairWatch.app
    for file in nl.lproj/Localizable.strings SpaceGrotesk-Bold.ttf Assets.car; do
      test -f "$watch/$file" || { echo "Not in the Watch app: $file" >&2; exit 1; }
    done
    test ! -e "$watch/core.js" || { echo "The Watch app has the script" >&2; exit 1; }
    if otool -L "$watch/TonePairWatch" | grep -E "JavaScriptCore|CoreMIDI|ExternalAccessory|CoreBluetooth"; then
      echo "The Watch app links something that can reach a device" >&2
      exit 1
    fi
    for key in CFBundleShortVersionString CFBundleVersion; do
      test "$(plutil -extract $key raw "$watch/Info.plist")" = "$(plutil -extract $key raw "$app/Info.plist")"
    done
    test "$(plutil -extract WKCompanionAppBundleIdentifier raw "$watch/Info.plist")" = "$(plutil -extract CFBundleIdentifier raw "$app/Info.plist")"
  done
  if plutil -extract UISupportedExternalAccessoryProtocols json -o - "$store/Info.plist" > /dev/null 2>&1 ||
    otool -L "$store/TonePair" | grep -q ExternalAccessory; then
    echo "The App Store app has the FX100 link" >&2
    exit 1
  fi
  test "$(plutil -extract UISupportedExternalAccessoryProtocols.0 raw "$side/Info.plist")" = com.line6.bt
  otool -L "$side/TonePair" | grep ExternalAccessory
  say "Both apps are complete"
}

update() { # over an app of 1.x with data in it
  build TonePairWeb Debug "iOS Simulator" ARCHS=arm64
  ios/update-test.sh "$derived/TonePairWeb-Debug/Build/Products/Debug-iphonesimulator/TonePairWeb.app" "$new" "$out"
  say "The update keeps the data"
}

widgets() { # on the Home Screen and the Live Activity, on an iPhone of its own
  local udid log=$derived/uitest.log
  udid=$(xcrun simctl create "TonePair widgets" "$(xcrun simctl list devicetypes | grep -E '^iPhone 1[67] \(' | tail -1 | grep -oE 'com\.apple[^)]*')")
  # shellcheck disable=SC2064 # this one, now
  trap "xcrun simctl shutdown $udid || true; xcrun simctl delete $udid" EXIT
  uitest() {
    xcodebuild -project ios/TonePair.xcodeproj -scheme TonePairUITests -destination "id=$udid" -derivedDataPath "$derived/TonePair-Debug" \
      "${here[@]}" -jobs "$cores" "$@" >> "$log" 2>&1
  }
  say "Test the widgets${tests[*]+ (${tests[*]})}"
  : > "$log"
  if ! { uitest -quiet build-for-testing && xcrun simctl bootstatus "$udid" -b > /dev/null && TEST_RUNNER_OUT="$out" uitest ${tests[@]+"${tests[@]}"} test-without-building; }; then
    grep -E "error:|Failing tests|^\s+WidgetTests" "$log" | sort -u | head -30
    cp "$log" "$out/widgets.log"
    exit 1
  fi
  say "The widgets work"
}

screens() {
  ios/shots.sh "$new" "$out"
  say "Every screen opened"
}
store() { # only when asked for
  ios/store-shots.sh "$new" "$out"
  say "The App Store pictures are made"
}
watch() {
  if [[ "$(xcrun simctl list runtimes)" != *watchOS* ]]; then # ios.yml sees this file and lets a Mac of GitHub do it
    echo "No Apple Watch simulator on this Mac: xcodebuild -downloadPlatform watchOS" | tee "$out/no-watch.txt"
    return
  fi
  FEW=${ONLY:+1} ios/watch-shots.sh "$new/Watch/TonePairWatch.app" "$out"
  say "The Watch app opened in every state"
}
phone() {
  update
  widgets
}

# Side by side: taking the screenshots is mostly waiting, so the Mac builds in the meantime, at a lower priority. One after the
# other on a Mac with little memory, such as GitHub's, or one that someone works on.
parts=(screens phone release watch)
tests=()
if [[ -n "${ONLY:-}" ]]; then
  parts=()
  SCREENS=""
  for part in $ONLY; do
    case $part in
      screen:*) SCREENS+=" ${part#screen:}" ;;
      audit) tests+=(-only-testing:TonePairUITests/AuditTests) ;;
      widgets) tests+=(-only-testing:TonePairUITests/WidgetTests) ;;
      update | release | watch | store) parts+=("$part") ;;
      *) echo "Unknown part: $part" >&2; exit 64 ;;
    esac
  done
  export SCREENS
  [[ -z "$SCREENS" ]] || parts+=(screens)
  [[ ${#tests[@]} -eq 0 ]] || parts+=(widgets)
  say "Only: $ONLY"
fi
gigabytes=$(($(sysctl -n hw.memsize) / 1073741824))
ids=()
for part in "${parts[@]}"; do
  ("$part") > "$derived/$part.txt" 2>&1 &
  ids+=($!)
  ((gigabytes >= 16)) && [[ -z "${GENTLE:-}" ]] || wait $! || true
done
failed=""
for n in "${!parts[@]}"; do
  wait "${ids[$n]}" || failed+=" ${parts[$n]}"
done
for part in "${parts[@]}"; do cat "$derived/$part.txt"; done
if [[ -n "$failed" ]]; then
  echo "Failed:$failed"
  for part in $failed; do
    echo "--- $part"
    tail -n 40 "$derived/$part.txt"
  done
  exit 1
fi
say "The native app passed${ONLY:+ the quick check}"
