#!/bin/bash
# Opens a simulator build on an iPhone 17 and an iPad (A16), or else the last iPhone and iPad in the list. Saves a
# screenshot of each and fails when the app has stopped.
# Usage: ios/smoke.sh <path to .app> <folder for the screenshots>
set -euo pipefail
app=$1
out=$2
bundle=$(plutil -extract CFBundleIdentifier raw "$app/Info.plist")
mkdir -p "$out"
for kind in iPhone iPad; do
  devices=$(xcrun simctl list devices available | grep -E "^ +$kind ") || { echo "No $kind simulator" >&2; exit 1; }
  udid=$({ grep -E "^ +$kind (17|\(A16\)) \(" <<< "$devices" || echo "$devices"; } | tail -1 |
    grep -oE '[0-9A-F]{8}(-[0-9A-F]{4}){3}-[0-9A-F]{12}')
  echo "$kind: $udid"
  xcrun simctl bootstatus "$udid" -b
  xcrun simctl install "$udid" "$app"
  xcrun simctl launch "$udid" "$bundle"
  sleep "${SMOKE_WAIT:-10}"
  xcrun simctl io "$udid" screenshot "$out/$kind.png"
  running=$(xcrun simctl spawn "$udid" launchctl list)
  xcrun simctl shutdown "$udid"
  grep -qE "^[0-9]+.*UIKitApplication:$bundle" <<< "$running" || { echo "$kind: the app stopped after opening" >&2; exit 1; }
done
