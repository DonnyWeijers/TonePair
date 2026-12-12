# ToneMatch for iPhone and iPad (FX100 test)

Browsers on iOS can't open a Bluetooth serial connection, and the FX100 only talks to iOS apps through Apple's
ExternalAccessory framework. This app wraps the normal ToneMatch page in a web view and gives it `navigator.serial`
backed by an ExternalAccessory session (`Resources/serial-shim.js` ↔ `Sources/AccessoryLink.swift`). The app only
passes bytes; the protocol and its safety rules stay in the page.

**Status: test.**

1. **The FX100's protocol name** is `com.line6.bt` (from the AMPLIFi Remote app's `Info.plist`). iOS only shows an
   accessory to apps that declare its protocol in `UISupportedExternalAccessoryProtocols` (`project.yml`). The FX100
   connects to iOS as an iAP1 accessory over classic Bluetooth.
2. **Unknown: whether the byte stream is the same** as over Bluetooth serial (Android, Chrome on a computer), where
   the session starts with `IAP x` text. Over ExternalAccessory, iOS handles the iAP layer itself.

Kemper (MIDI) is not in the app yet.

## Find the real protocol name

It is in the AMPLIFi Remote app's `Info.plist`. On a Mac with Apple Silicon, if AMPLIFi Remote is installed from the
App Store:

```sh
find /Applications -maxdepth 4 -name Info.plist -path '*AMPLIFi*' -exec plutil -extract UISupportedExternalAccessoryProtocols json -o - {} \;
```

Otherwise with Apple Configurator (Mac App Store): connect the iPhone, *Actions > Add > Apps*, pick AMPLIFi Remote,
and stop at the "already installed" question. The `.ipa` is then in
`~/Library/Group Containers/K36BKF7T3D.group.com.apple.configurator/Library/Caches/Assets/TemporaryItems/MobileApps/`:

```sh
unzip -p "<file>.ipa" 'Payload/*.app/Info.plist' > /tmp/amplifi.plist
plutil -extract UISupportedExternalAccessoryProtocols json -o - /tmp/amplifi.plist
```

Put the name(s) in `project.yml`, run `./setup.sh` again and rebuild.

## Build and install (free Apple ID)

Needs a Mac with Xcode and `brew install xcodegen`.

1. Create `ios/local.env` (not in git) with a bundle identifier of your own:
   `printf 'TONEMATCH_BUNDLE_ID=nl.yourname.tonematch\n' > ios/local.env`
2. `ios/setup.sh` (optionally `npm run build` first, to use the page from this checkout instead of the latest release).
3. Open `ios/ToneMatch.xcodeproj`. In *Signing & Capabilities*: *Automatically manage signing* on, *Team* = your
   Personal Team. Connect the iPhone and pick it as the run destination, so Xcode can register it.
4. Keep the team for later `setup.sh` runs: `grep -m1 DEVELOPMENT_TEAM ios/ToneMatch.xcodeproj/project.pbxproj`
   gives the ID; add `TONEMATCH_TEAM=<id>` to `ios/local.env`.
5. Turn on Developer Mode (iOS: Settings > Privacy & Security), trust your Apple ID (Settings > General > VPN & Device
   Management), and Run.

With a free Apple ID the app runs for 7 days, then it needs a new Run from Xcode. CI (`.github/workflows/ios.yml`)
builds an unsigned `ToneMatch-unsigned.ipa` as an artifact, which SideStore or AltStore can sign with your own Apple ID.

## Test on the FX100

1. Pair the FX100 in iOS Settings > Bluetooth. Close the AMPLIFi Remote app completely (the FX100 takes one controller).
2. Tab **FX100-test**: is the FX100 listed, with which protocols? If nothing is listed, the protocol name is wrong.
   *Zoek Bluetooth-accessoire…* shows iOS's own picker for accessories that are not paired yet.
3. **Luistertest** opens the connection for 3 s without sending anything and logs what arrives.
4. Tab **ToneMatch**: *Verbind via Bluetooth*. The FX100's Bluetooth log in the page shows the sync.
5. *Kopieer log* on the test tab and in the page, and share both. The logs hold no serial numbers.

The page can be inspected from Safari on a Mac (*Develop* menu) while the app runs.
