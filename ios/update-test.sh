#!/bin/bash
# The update from 1.x to 2.0 on an iPhone simulator: the app with the web view keeps a tone, a setlist and settings, the native
# app goes over it and has to have them. A script in the page of this copy stands in for the player.
# Usage: ios/update-test.sh <TonePairWeb.app> <TonePair.app> <folder>
set -euo pipefail
out=$3
mkdir -p "$out"
old=$(mktemp -d)/TonePairWeb.app
cp -R "$1" "$old"
new=$2
bundle=$(plutil -extract CFBundleIdentifier raw "$new/Info.plist")
test "$(plutil -extract CFBundleIdentifier raw "$old/Info.plist")" = "$bundle"
perl -0pi -e 's|<head>|<head><script>
localStorage.setItem("tones", JSON.stringify([{id:"t1",scope:"song",artist:"Update Band",song:"Kept Song",guitar:"hb",device:"kemper",category:"crunch",params:{gain:3.3},at:1766000000000}]));
localStorage.setItem("setlists", JSON.stringify([{id:"s1",name:"Kept Gig",at:1766000000000,songs:[{artist:"Update Band",song:"Kept Song",tone:"t1"}]}]));
localStorage.setItem("device", JSON.stringify("kemper"));
localStorage.setItem("onboarded", "true");
</script>|' "$old/TonePair.html"
grep -q "Kept Gig" "$old/TonePair.html"
udid=$(xcrun simctl create "TonePair update" "$(xcrun simctl list devicetypes | grep -E '^iPhone 1[67] \(' | tail -1 | grep -oE 'com\.apple[^)]*')")
trap 'xcrun simctl shutdown "$udid" || true; xcrun simctl delete "$udid"' EXIT
xcrun simctl bootstatus "$udid" -b > /dev/null
xcrun simctl install "$udid" "$old"
xcrun simctl launch "$udid" "$bundle" > /dev/null
sleep 20 # the web view writes its storage some time later
xcrun simctl terminate "$udid" "$bundle"
xcrun simctl install "$udid" "$new"
xcrun simctl launch "$udid" "$bundle" -screen kept > /dev/null
sleep 15
xcrun simctl io "$udid" screenshot --type=jpeg "$out/update.jpg" 2> /dev/null
data=$(xcrun simctl get_app_container "$udid" "$bundle" data)/Library/Application\ Support/TonePair
ls "$data"
for text in "Kept Song" "Kept Gig" kemper; do
  grep -rqF "$text" "$data" || { echo "::error::Not moved from 1.x: $text"; exit 1; }
done
echo "The tone, the setlist and the device moved over"
