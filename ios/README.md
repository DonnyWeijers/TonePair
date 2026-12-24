# TonePair for iPhone and iPad

This is the 1.x app. Its targets are called `TonePairWeb`, because the native app of
[docs/native-app.md](../docs/native-app.md) gets the name `TonePair`; under the icon both say TonePair.

Browsers on iOS can't reach either device: there is no Web Serial (FX100) and no Web MIDI (Kemper). This app wraps
the normal TonePair page in a web view and adds both:

| Page API | App side | Device |
|---|---|---|
| `navigator.serial` (`Resources/serial-shim.js`) | ExternalAccessory session (`Sources/AccessoryLink.swift`) | Line 6 AMPLIFi FX100 over Bluetooth |
| `navigator.requestMIDIAccess` (`Resources/midi-shim.js`) | CoreMIDI (`Sources/MIDIBridge.swift`) | Kemper Profiler over USB |

The app only passes bytes and MIDI messages; the protocols and their safety rules stay in the page.

**Connection screen.** Above the page the app shows a native bar with the device and its status; it opens a sheet
(`Sources/ConnectionView.swift`) with the device choice, the status, the steps to connect, help, the rig and the demo.
*More settings* opens the page's own sheet for the rig tools and Advanced; the page hides its device chip and the parts
the native sheet has, and its Connect button opens the native sheet. The page reports its state
(`src/ui/native.ts`, message `connection` on `tmApp`) and the sheet's actions go through the page's own controls
(`window.TonePairNative`), so there is one copy of the device logic.

**Screen stays on** while the page plays a setlist: message `awake` on `tmApp` sets the idle timer.

**Shortcuts** (`Sources/Shortcuts.swift`, App Intents): *Next song*, *Previous song* and *Send a saved tone*, for the
Shortcuts app, Siri and the Action button. They open the app and call `window.TonePairShortcut` in the page
(`src/ui/shortcuts.ts`), which uses its own buttons' code: Next sends only while *Send as I go* is on, and a send goes
through the device's checks. The page answers with a sentence, also for what went wrong (nothing connected, no rig).

**Hear which song is playing** (`Sources/SongListener.swift`, iOS 17 and newer): message `hear` on `tmApp` listens with
Apple's ShazamKit for at most 20 seconds and answers with the song; `stopHearing` turns the microphone off. The sheet is
the page's (`src/ui/hear.ts`). It needs the ShazamKit **app service** on the App ID, once: Certificates, Identifiers &
Profiles > Identifiers > the app's bundle identifier > tab **App Services** > **ShazamKit** > Save
(<https://developer.apple.com/help/account/services/shazamkit>). There is no entitlement for it, so nothing in the project
or the signing changes, and a build cannot show that it is missing: then the app says that song recognition isn't working,
with `com.apple.ShazamKit 202` under *Details*. A free Apple ID may not offer the service.

**Two apps from one source** (`project.yml`):

| Scheme | For | FX100 | Diagnostics tab |
|---|---|---|---|
| `TonePairWeb` | the App Store and TestFlight | no: the page shows the values to set by hand | no |
| `TonePairWebSideload` | your own iPhone or iPad (Xcode, SideStore) | yes | yes ("FX100-test") |

The FX100's accessory protocol `com.line6.bt` belongs to Line 6's MFi accessory, and Apple leaves it to the accessory
maker which apps may use it ("The manufacturer of an MFi accessory decides which third-party apps may communicate with
their accessories", <https://developer.apple.com/documentation/externalaccessory>). So the App Store app leaves out
`AccessoryLink.swift`, `WriteQueue.swift`, `Diagnostics.swift`, `serial-shim.js` and the protocol key; the sideload app has them, with the
Swift compilation condition `FX100`. CI builds both and checks this. The page sees
`window.TonePairApp` (`src/lib/env.ts` `APP`) and shows connection tips for iPhone/iPad instead of for a computer.

**Status**
- **FX100: works** (connect, read the live tone, send). Its accessory protocol is `com.line6.bt` (from the AMPLIFi
  Remote app's `Info.plist`); it connects to iOS as an iAP1 accessory over classic Bluetooth, and the byte stream is
  the same as over Bluetooth serial.
- **Kemper: to test.** The Stage is a standard USB MIDI device (Profiler OS 10.2+), which iOS supports.

**Icon.** `TonePairWeb/Assets.xcassets/AppIcon.appiconset` holds one 1024 px icon with dark and tinted variants: the
page's own amber waveform (`src/offline.ts`), no third-party mark. `node scripts/ios-icon.mjs` draws them again
(Playwright's Chromium); the default icon is written without an alpha channel, which App Store Connect requires.

**Store listing.** Texts, review notes and the other App Store Connect answers: `store/` (screenshots:
`node scripts/ios-screenshots.mjs` after `npm run build`).

**Privacy files.** `Resources/PrivacyInfo.xcprivacy` is the app's privacy manifest: no tracking, no collected data,
no "required reason" API. Keep it true: a change that adds `UserDefaults`, file timestamps, disk space, boot time or
a third-party SDK must update it. The permission prompts are in `Resources/<language>.lproj/InfoPlist.strings`.

## Build and install (free Apple ID)

Needs a Mac with Xcode and `brew install xcodegen`.

1. Create `ios/local.env` (not in git) with a bundle identifier of your own:
   `printf 'TONEPAIR_BUNDLE_ID=nl.yourname.tonepair\n' > ios/local.env`
2. `ios/setup.sh`. It takes the page from `dist/` if you ran `npm run build` (Node 22.18+), else from the latest
   GitHub release.
3. Open `ios/TonePair.xcodeproj` and pick the scheme: `TonePairWebSideload` for the FX100, `TonePairWeb` for the
   App Store app. In *Signing & Capabilities*: *Automatically manage signing* on, *Team* = your
   Personal Team. Connect the iPhone and pick it as the run destination, so Xcode can register it.
4. Keep the team for later `setup.sh` runs: `grep -m1 DEVELOPMENT_TEAM ios/TonePair.xcodeproj/project.pbxproj`
   gives the ID; add `TONEPAIR_TEAM=<id>` to `ios/local.env`.
5. Turn on Developer Mode (iOS: Settings > Privacy & Security), trust your Apple ID (Settings > General > VPN & Device
   Management), and Run.

With a free Apple ID the app runs for 7 days, then it needs a new Run from Xcode. CI (`.github/workflows/ios.yml`)
builds both apps. Started by hand (Actions > iOS > Run workflow) it keeps the sideload app as an unsigned `TonePair-sideload-unsigned.ipa` artifact, which SideStore or AltStore can sign with your own Apple ID.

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

## TestFlight from CI

`.github/workflows/ios-testflight.yml` builds the page from the same commit, archives the App Store app (scheme
`TonePairWeb`, no FX100) with Xcode 26, signs it
with automatic signing and uploads it to App Store Connect. It only runs when you start it (Actions > iOS TestFlight >
Run workflow). One-time setup:

1. In App Store Connect: register the bundle identifier, create the app record, and create an API key under
   Users and Access > Integrations > App Store Connect API. Automatic signing in CI uses a cloud-managed distribution
   certificate, which needs a key with the Admin role.
2. In the repository: Settings > Environments > new environment `testflight`, with yourself as required reviewer and
   limited to the `main` branch. Add these environment secrets:
   `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8` (the whole text of the `.p8` file), `IOS_BUNDLE_ID`, `IOS_TEAM_ID`.
3. Run the workflow once with *upload* off: it archives and signs without sending anything.

**With the FX100 link.** Turn on *fx100* when you start the workflow. It then archives the scheme `TonePairWebSideload`,
marks the build *TestFlight Internal Only* (App Store Connect does not take it for external testers or the App Store) and
gives it a build number that ends in `.100`. Never submit such a build for review. Apple's Developer Program License
Agreement, 3.3.7 A, holds for TestFlight too: only do this when Line 6 has put the app on the approved list of its MFi
accessory and Apple's MFi Program has approved that. Line 6 needs the app name, version, bundle identifier (the secret
`IOS_BUNDLE_ID`; keep it out of this repository), the protocol `com.line6.bt` and a description.

The build number is the workflow's run number, so every upload is new. The app version is `MARKETING_VERSION` in
`project.yml` (1.0.0 is the first App Store version; it has its own numbering, apart from the page's version in the
footer); raise it for a new App Store version. The identifiers and the key stay in the secrets: never commit them.

## FX100 (sideload app only)

1. Pair the FX100 in iOS Settings > Bluetooth. Close the AMPLIFi Remote app completely (the FX100 takes one controller).
2. Tab **FX100-test** lists what iOS shows the app (name, firmware, protocols). **Luistertest** opens the connection
   for 3 s without sending anything and logs what arrives.
3. Tab **TonePair**: tap the bar at the top, choose the FX100 and *Verbind via Bluetooth*. The Bluetooth log is under
   *Meer instellingen > Geavanceerd*.
4. To check on the hardware: switch the FX100 off while connected. As soon as iOS reports the link gone, the page says
   so and the next change is refused; nothing is shown as sent.

## Kemper

1. Connect the Stage's USB-B port to the iPhone or iPad: a USB-B to USB-C cable, or for Lightning the Lightning to
   USB 3 Camera Adapter. Close other MIDI apps.
2. Tab **TonePair**: tap the bar at the top, choose the Kemper and *Verbind MIDI*, then *Meer instellingen >
   Geavanceerd > Diagnose*. The app log (in *Meld een probleem*, and on the **FX100-test** tab in the
   sideload app) also lists the MIDI ports the app sees.

### Kemper hardware checklist (#35, not run yet)

Run on a Profiler Stage (OS 10.2 or newer) with an iPhone (USB-C) and an iPad, then record the date, devices and
OS versions here.

- [ ] Connect: *Verbind MIDI* lists the Stage; *Diagnose* reads the active rig name.
- [ ] Scan rigs (*Meer instellingen*): the names match the Stage, and the scanned rigs are in the bar's *Rig om te bewerken*.
- [ ] Send with read-back, protocol NRPN, then SysEx: every value confirmed.
- [ ] Unplug the cable during a send: the send stops with an error, nothing is reported as sent.
- [ ] Change the rig on the Stage during live edit: live edit stops (the page's rig check).
- [ ] App to the background and back: the MIDI connection still works, or the page says it must reconnect.
- [ ] Plug in a second MIDI device during a rig-name read: the read still completes.
- [ ] *Check my tone*: the app asks for the microphone, and the meters follow the guitar (USB audio or microphone).
- [ ] Microphone switched off for TonePair in Settings: *Check my tone* says so, and *Open Settings* opens the app's page there.
- [ ] *Hear which song is playing*: a song from a speaker is found within 20 seconds, and *Get this tone* shows its tone. The
      orange microphone dot is gone once the song is found, and after *Cancel*.
- [ ] The same after *Check my tone* was open, and *Check my tone* again after that: both hear sound.
- [ ] The same with the Stage connected over USB: note whether iOS listens to the Stage or to the iPhone's own microphone.
- [ ] *Meld een probleem* (bottom of the page): the text names no rig, *Deel het verslag…* opens the share sheet and Mail gets the file,
      *Kopieer de tekst* pastes in Notes, and *Open een GitHub-issue* opens Safari with the text ready to paste.
- [ ] Delete one of your own guitars: the app asks first; *Annuleer* keeps it, *OK* deletes it.

## Find an accessory's protocol name

iOS only shows an accessory to apps that declare its protocol in `UISupportedExternalAccessoryProtocols`
(`project.yml`, target `TonePairWebSideload`). The name is in the maker's app's `Info.plist`. With Apple Configurator (Mac App Store): connect the
iPhone, *Actions > Add > Apps*, pick the app, and leave the "already exists" question open. The download is then a file
named after the App Store id (no extension) in
`~/Library/Group Containers/K36BKF7T3D.group.com.apple.configurator/Library/Caches/Assets/TemporaryItems/MobileApps/*/`.
Copy it in Finder (Terminal may not be allowed in), then:

```sh
unzip -p <copy> 'Payload/*.app/Info.plist' > /tmp/app.plist
plutil -extract UISupportedExternalAccessoryProtocols json -o - /tmp/app.plist
```

The page can be inspected from Safari on a Mac (*Develop* menu) while the app runs.
