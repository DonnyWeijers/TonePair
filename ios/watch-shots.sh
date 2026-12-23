#!/bin/bash
# Opens a debug simulator build of the Watch app in every state, on the sizes the board shows (40, 45 and 49 mm), and saves a
# screenshot of each. Without an iPhone: the states come from the app itself (`-screen`, RemoteScreen.swift).
# Usage: ios/watch-shots.sh <path to .app> <folder> ; FEW=1 for a fix: the smallest Watch, where things stop fitting, and 45 mm
set -euo pipefail
app=$1
out=$2
bundle=$(plutil -extract CFBundleIdentifier raw "$app/Info.plist")
mkdir -p "$out"
made=()
trap 'for udid in ${made[@]+"${made[@]}"}; do xcrun simctl shutdown "$udid" 2> /dev/null || true; xcrun simctl delete "$udid" || true; done' EXIT
create() { # sizes in mm, the first one that this Xcode still has; sets $udid
  local size type why=""
  for size in "$@"; do
    while read -r type; do
      if udid=$(xcrun simctl create "TonePair watch $size" "$type" 2> "$out/watch.txt" < /dev/null); then
        rm "$out/watch.txt"
        made+=("$udid")
        return
      fi
      why=$(tail -n 1 "$out/watch.txt")
    done < <(xcrun simctl list devicetypes | grep "Apple Watch.*(${size}mm)" | tail -r | grep -oE 'com\.apple[^)]*')
  done
  echo "No Apple Watch of $* mm: ${why:-not in the list}. Simulators here: $(xcrun simctl list runtimes | grep -oE '^(iOS|watchOS)[^(]*' | tr '\n' ' ')" >&2
  return 1
}
shots() { # simulator, name, screens
  local udid=$1 name=$2 screen running
  shift 2
  xcrun simctl bootstatus "$udid" -b > /dev/null
  xcrun simctl install "$udid" "$app"
  xcrun simctl launch "$udid" "$bundle" -screen remote > /dev/null
  sleep 10
  for screen in "$@"; do
    xcrun simctl launch --terminate-running-process "$udid" "$bundle" -screen "$screen" > /dev/null
    sleep 4
    xcrun simctl io "$udid" screenshot --type=jpeg "$out/watch-$name-$screen.jpg" 2> /dev/null
  done
  xcrun simctl launch --terminate-running-process "$udid" "$bundle" -screen auto -AppleLanguages '(nl)' > /dev/null
  sleep 4
  xcrun simctl io "$udid" screenshot --type=jpeg "$out/watch-$name-nl-auto.jpg" 2> /dev/null
  running=$(xcrun simctl spawn "$udid" launchctl list)
  grep -qE "^[0-9]+.*$bundle" <<< "$running" || { echo "Watch $name: the app stopped" >&2; return 1; }
}
create 45 46
middle=$udid
create 40
small=$udid
if [[ -n "${FEW:-}" ]]; then
  shots "$middle" 45 remote last list
  xcrun simctl shutdown "$middle"
  shots "$small" 40 remote auto last failed none list
  exit
fi
create 49
large=$udid
if [[ -n "${GENTLE:-}" ]]; then # one at a time on a Mac someone works on
  shots "$middle" 45 remote auto autooff sending sent failed off last away closed none list
  xcrun simctl shutdown "$middle"
  shots "$small" 40 remote auto autooff last failed away none list
  xcrun simctl shutdown "$small"
  shots "$large" 49 remote auto sent list
else
  shots "$middle" 45 remote auto autooff sending sent failed off last away closed none list & a=$!
  shots "$small" 40 remote auto autooff last failed away none list & b=$!
  shots "$large" 49 remote auto sent list & c=$!
  wait $a
  wait $b
  wait $c
fi
