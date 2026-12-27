# TonePair for iPhone and iPad

Browsers on iOS can't reach the amps: there is no Web Serial (FX100) and no Web MIDI (Kemper). This app can. Its screens are
SwiftUI; the tone rules, the search and the code that talks to the amps are the website's own TypeScript. How it is built:
[docs/native-app.md](../docs/native-app.md).

| What the shared code uses | App side | Device |
|---|---|---|
| `navigator.serial` (`src/native/shims/serial-shim.js`) | ExternalAccessory session (`FX100/AccessoryLink.swift`) | Line 6 AMPLIFi FX100 over Bluetooth |
| `navigator.requestMIDIAccess` (`src/native/shims/midi-shim.js`) | CoreMIDI (`Sources/MIDIBridge.swift`) | Kemper Profiler over USB, other MIDI gear |

Swift only passes bytes and MIDI messages; the protocols and their safety rules stay in the shared code.

**Shortcuts** (`Sources/Shortcuts.swift`, App Intents): *Next song*, *Previous song* and *Send a saved tone*, for the Shortcuts app,
Siri and the Action button. They open the app. Next sends only while *Send as I go* is on, and a send goes through the device's
checks. The answer is a sentence, also for what went wrong (nothing connected, no rig).

**Hear which song is playing** (`Sources/SongListener.swift`) listens with Apple's ShazamKit for at most 20 seconds. It needs the ShazamKit **app service** on the App ID, once: Certificates, Identifiers &
Profiles > Identifiers > the app's bundle identifier > tab **App Services** > **ShazamKit** > Save
(<https://developer.apple.com/help/account/services/shazamkit>). There is no entitlement for it, so nothing in the project
or the signing changes, and a build cannot show that it is missing: then the app says that song recognition isn't working,
with `com.apple.ShazamKit 202` under *Details*. A free Apple ID may not offer the service.

**Two apps from one source** (`project.yml`):

| Scheme | For | FX100 |
|---|---|---|
| `TonePair` | the App Store and TestFlight | no: the app shows the values to set by hand |
| `TonePairSideload` | your own iPhone or iPad (Xcode, SideStore), and internal testers | yes |

The FX100's accessory protocol `com.line6.bt` belongs to Line 6's MFi accessory, and Apple leaves it to the accessory
maker which apps may use it ("The manufacturer of an MFi accessory decides which third-party apps may communicate with
their accessories", <https://developer.apple.com/documentation/externalaccessory>). So the App Store app leaves out the folder
`FX100/` and the protocol key; the sideload app has them, with the Swift compilation condition `FX100`. `ios/mac-check.sh` builds
both and checks this.

**Status** of the devices with 1.x
- **FX100: worked** (connect, read the live tone, send). It connects to iOS as an iAP1 accessory over classic Bluetooth, and the
  byte stream is the same as over Bluetooth serial.
- **Kemper: to test.** The Stage is a standard USB MIDI device (Profiler OS 10.2+), which iOS supports.

**Icon.** `TonePair/Assets.xcassets/AppIcon.appiconset` holds one 1024 px icon with dark and tinted variants: the
page's own amber waveform (`src/offline.ts`), no third-party mark. `node scripts/ios-icon.mjs` draws them again
(Playwright's Chromium); the default icon is written without an alpha channel, which App Store Connect requires.

**Store listing.** Texts, review notes, screenshots and the other App Store Connect answers: `store/`.

**Privacy files.** `Resources/PrivacyInfo.xcprivacy` is the app's privacy manifest: no tracking, no collected data,
no "required reason" API. Keep it true: a change that adds `UserDefaults`, file timestamps, disk space, boot time or
a third-party SDK must update it. The permission prompts are in `Resources/<language>.lproj/InfoPlist.strings`.

## Build and install (free Apple ID)

Needs a Mac with Xcode and `brew install xcodegen`.

1. Create `ios/local.env` (not in git) with a bundle identifier of your own:
   `printf 'TONEPAIR_BUNDLE_ID=nl.yourname.tonepair\n' > ios/local.env`
2. `npm ci && npm run build:app` (Node 22.18+), then `ios/setup.sh`.
3. Open `ios/TonePair.xcodeproj` and pick the scheme: `TonePairSideload` for the FX100, `TonePair` for the
   App Store app. In *Signing & Capabilities*: *Automatically manage signing* on, *Team* = your
   Personal Team. Connect the iPhone and pick it as the run destination, so Xcode can register it.
4. Keep the team for later `setup.sh` runs: `grep -m1 DEVELOPMENT_TEAM ios/TonePair.xcodeproj/project.pbxproj`
   gives the ID; add `TONEPAIR_TEAM=<id>` to `ios/local.env`.
5. Turn on Developer Mode (iOS: Settings > Privacy & Security), trust your Apple ID (Settings > General > VPN & Device
   Management), and Run.

With a free Apple ID the app runs for 7 days, then it needs a new Run from Xcode. To install it with SideStore or
AltStore, archive the scheme `TonePairSideload` without signing.

## The Apple account, once for 2.0's widgets and Watch app

As Account Holder or Admin, in [Certificates, Identifiers & Profiles](https://developer.apple.com/account/resources/identifiers/list), with the
app's own bundle identifier in place of `<app>`:

1. Identifiers, **+**, App Groups: register `group.<app>`.
2. Open the App ID `<app>`: turn on App Groups, Configure, choose that group, save.
3. Identifiers, **+**, App IDs, App: register `<app>.widgets`, and give it App Groups with the same group.
4. The same for `<app>.watchkitapp`, without App Groups.

For iCloud sync (optional):

5. Open the App ID `<app>`: turn on iCloud, save. Apple may offer to register a container: register none and leave the list empty,
   because the app only uses the key-value storage. The widgets and the Watch app do not get iCloud.
6. Add `TONEPAIR_ICLOUD=YES` to `ios/local.env` and run `ios/setup.sh` again. The build then has the entitlement
   `com.apple.developer.ubiquity-kvstore-identifier`, which a script that checks the permissions of an upload has to know.

Automatic signing makes the new profiles. It can also make the identifiers by itself, but not surely the group and its two links. A
simulator needs none of this.

## TestFlight and the App Store

Only the owner uploads, with a script outside this repository ([docs/testing.md](../docs/testing.md), "TestFlight"). There is a normal
build, and a separate one with the FX100 link.

**With the FX100 link** the build is marked *TestFlight Internal Only*: App Store Connect does not take it for external testers or
the App Store. Never submit such a build for review. Apple's Developer Program License Agreement, 3.3.7 A, holds for TestFlight
too: only do this when Line 6 has put the app on the approved list of its MFi accessory and Apple's MFi Program has approved that.
Line 6 needs the app name, version, bundle identifier (keep it out of this repository), the protocol `com.line6.bt` and a
description.

The app version is `MARKETING_VERSION` in `project.yml`. It has its own numbering, apart from the page's version in the footer;
raise it for a new App Store version.

## FX100 (sideload app only)

1. Pair the FX100 in iOS Settings > Bluetooth. Close the AMPLIFi Remote app completely (the FX100 takes one controller).
2. Tap the device at the top right, choose the FX100 and connect. The Bluetooth log is in the same screen; it shows what iOS lists
   and what goes over the link.
3. To check on the hardware: switch the FX100 off while connected. As soon as iOS reports the link gone, the app says so and the
   next change is refused; nothing is shown as sent.

## Kemper

1. Connect the Stage's USB-B port to the iPhone or iPad: a USB-B to USB-C cable, or for Lightning the Lightning to
   USB 3 Camera Adapter. Close other MIDI apps.
2. Tap the device at the top right, choose the Kemper and *Verbind MIDI*. *Diagnose* is under *Geavanceerd*. The app log (in
   *Meld een probleem*) also lists the MIDI ports the app sees.

### Kemper hardware checklist (#35, not run yet)

Run on a Profiler Stage (OS 10.2 or newer) with an iPhone (USB-C) and an iPad, then record the date, devices and
OS versions here.

- [ ] Connect: *Verbind MIDI* lists the Stage; *Diagnose* reads the active rig name.
- [ ] Scan rigs (under the device): the names match the Stage, and the scanned rigs are under *Rig om te bewerken*.
- [ ] Send with read-back, protocol NRPN, then SysEx: every value confirmed.
- [ ] Unplug the cable during a send: the send stops with an error, nothing is reported as sent.
- [ ] Change the rig on the Stage during live edit: live edit stops (the rig check).
- [ ] App to the background and back: the MIDI connection still works, or the app says it must reconnect.
- [ ] Plug in a second MIDI device during a rig-name read: the read still completes.
- [ ] *Check my tone*: the app asks for the microphone, and the meters follow the guitar (USB audio or microphone).
- [ ] Microphone switched off for TonePair in Settings: *Check my tone* says so, and *Open Settings* opens the app's page there.
- [ ] *Hear which song is playing*: a song from a speaker is found within 20 seconds, and *Get this tone* shows its tone. The
      orange microphone dot is gone once the song is found, and after *Cancel*.
- [ ] The same after *Check my tone* was open, and *Check my tone* again after that: both hear sound.
- [ ] The same with the Stage connected over USB: note whether iOS listens to the Stage or to the iPhone's own microphone.
- [ ] *Meld een probleem* (under More): the text names no rig, sharing it opens the share sheet and Mail gets the file,
      *Kopieer de tekst* pastes in Notes, and *Open een GitHub-issue* opens Safari with the text ready to paste.
- [ ] Delete one of your own guitars: the app asks first; *Annuleer* keeps it, *OK* deletes it.

## Find an accessory's protocol name

iOS only shows an accessory to apps that declare its protocol in `UISupportedExternalAccessoryProtocols`
(`project.yml`, target `TonePairSideload`). The name is in the maker's app's `Info.plist`. With Apple Configurator (Mac App Store): connect the
iPhone, *Actions > Add > Apps*, pick the app, and leave the "already exists" question open. The download is then a file
named after the App Store id (no extension) in
`~/Library/Group Containers/K36BKF7T3D.group.com.apple.configurator/Library/Caches/Assets/TemporaryItems/MobileApps/*/`.
Copy it in Finder (Terminal may not be allowed in), then:

```sh
unzip -p <copy> 'Payload/*.app/Info.plist' > /tmp/app.plist
plutil -extract UISupportedExternalAccessoryProtocols json -o - /tmp/app.plist
```
