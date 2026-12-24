#!/bin/bash
# The App Store pictures of the native app (ios/store/README.md): six screens on an iPhone 6.9" and an iPad 13", in English and Dutch,
# from a debug simulator build with the demo Stage and made-up songs (StoreShots in Shots.swift). On simulators of its own, deleted afterwards.
# Usage: ios/store-shots.sh <path to .app> <folder> ; writes <folder>/store/<en|nl>/<iphone|ipad>-<n>-<screen>.jpeg. Not .jpg: the owner's
# MacBook makes every .jpg and .png smaller before it hands them over, and the App Store wants these exact sizes.
set -euo pipefail
app=$1
out=$2/store
bundle=$(plutil -extract CFBundleIdentifier raw "$app/Info.plist")
made=()
trap 'for udid in ${made[@]+"${made[@]}"}; do xcrun simctl shutdown "$udid" 2> /dev/null || true; xcrun simctl delete "$udid" || true; done' EXIT

open() { # screen, seconds
  xcrun simctl launch --terminate-running-process "$udid" "$bundle" -store YES -screen "$1" > /dev/null
  sleep "$2"
}
language() { # en or nl, region: of the whole simulator, so the date in the iPad's status bar is in it too
  xcrun simctl spawn "$udid" defaults write .GlobalPreferences AppleLanguages -array "$1-$2"
  xcrun simctl spawn "$udid" defaults write .GlobalPreferences AppleLocale "$1_$2"
  xcrun simctl shutdown "$udid"
  xcrun simctl bootstatus "$udid" -b > /dev/null
}
shots() { # name, device types (the first one this Xcode has), size
  local name=$1 types=$2 size=$3 type lang screen wait n file got
  type=$(xcrun simctl list devicetypes | grep -E "^($types)" | tail -1 | grep -oE 'com\.apple[^)]*') || { echo "No simulator for: $types" >&2; return 1; }
  udid=$(xcrun simctl create "TonePair store $name" "$type")
  made+=("$udid")
  xcrun simctl bootstatus "$udid" -b > /dev/null
  for lang in en nl; do
    if [[ $lang == en ]]; then language en US; else language nl NL; fi
    xcrun simctl ui "$udid" appearance dark
    xcrun simctl status_bar "$udid" override --time "2027-01-08T09:41:00.000$(date +%z | sed 's/..$/:&/')" --dataNetwork wifi --wifiMode active --wifiBars 3 \
      --cellularMode active --cellularBars 4 --batteryState discharging --batteryLevel 100
    xcrun simctl uninstall "$udid" "$bundle" # the other language saved its setlist
    xcrun simctl install "$udid" "$app"
    mkdir -p "$out/$lang"
    n=0
    for screen in tone sent find check play tones; do
      n=$((n + 1))
      wait=9
      case $screen in
        tone) [[ $n -gt 1 ]] || open tone 15 ;; # the first start of an app takes longer
        check) wait=40 ;; # the simulator first works out the sound, then the meter comes to rest
        play) open tones 30 ;; # saves the songs and makes the setlist; the picture comes after a new start, without its message
      esac
      open "$screen" "$wait"
      file=$out/$lang/$name-$n-$screen.jpeg
      xcrun simctl io "$udid" screenshot --type=jpeg "$file" 2> /dev/null
      got=$(sips -g pixelWidth -g pixelHeight "$file" | awk '/pixel/ { printf "%s ", $2 }')
      [[ "$got" == "$size " ]] || { echo "$file is $got, the App Store wants $size" >&2; return 1; }
    done
    xcrun simctl spawn "$udid" launchctl list | grep -E "^[0-9]+.*UIKitApplication:$bundle" > /dev/null || { echo "$name, $lang: the app stopped" >&2; return 1; }
  done
  xcrun simctl shutdown "$udid"
}
shots iphone "iPhone 1[67] Pro Max " "1320 2868"
shots ipad "iPad Pro 13-inch " "2064 2752"
