# TonePair

![TonePair: search a song, get a suggested tone, turn the knobs, pick the device](docs/demo.gif)

A web app for guitar multi-effects processors and profilers. Paste a Spotify link or search by title and artist, and TonePair
suggests a tone for your guitar and sends it to your device. It is one HTML file without a backend, in Dutch and English: the
interface follows your browser's language, and a menu at the bottom of the page switches it.

## Use

Open <https://tonepair.don.sh>, or download `TonePair.html` from the
[latest release](https://github.com/DonnyWeijers/TonePair/releases/latest) and open the file. Sending needs **Chrome or Edge**
on a computer. Without hardware, start the **demo** in the connection panel: a simulated Kemper Stage to connect, scan and
send to.

The iPhone and iPad app, with an Apple Watch remote, sends to a Kemper over USB; that is not checked on a real
Kemper yet. How to build it: [`ios/`](ios/README.md).

- **A tone from a song.** Artist and genre give a tone type (clean, edge of breakup, crunch, rhythm drive, lead or high gain) and
  settings from 0 to 10, adjusted for your guitar. The card says what the suggestion is based on and how sure it is.
- **Knobs** to fine-tune it, with a tip per block on which amp, cab or effect type fits. **Adjust live** sends every change as you
  make it.
- **Save this tone** keeps it for the song or for every song by the artist. **My tones** lists them, and exports and imports a
  [file](docs/tone-file.md). A tone can also be shared as a link or a QR code; the tone is in the link itself.
- **Setlists** step through songs at a rehearsal or gig with large buttons, the arrow keys or a page-turner pedal. Next only
  shows the tone, unless you turn on **Send as I go**.
- **My guitars** holds your guitars: a name, the pickup type and whether it is louder or quieter than usual for its type. The
  adjustment per pickup type is in `GTR` in `src/tone/data.ts`.
- **Tone analysis** listens over USB audio or the microphone and compares low, mid and high between two snapshots.
- **Diagnostics**: MIDI diagnose with a checklist, a MIDI monitor and a Bluetooth log.
- **In the app only**: hear which song is playing (Apple's ShazamKit), and Next, Previous and send a saved tone from Shortcuts,
  Siri and the Action button.

## Supported devices

| Device | Status | Connection |
|---|---|---|
| Kemper Profiler Stage (MK1) | Works | USB MIDI (NRPN or SysEx) via Web MIDI |
| Kemper Profiler Head, Rack, Player and the MK 2 models | Should work, never tried on one. Run **Diagnose** first: it finds how the model answers. A Player has fewer effect blocks, so some settings can stay unconfirmed | The same |
| Line 6 AMPLIFi FX100 | In the browser tested against a simulated FX100 only. The iOS app has worked with a real one | Bluetooth (SPP) via Web Serial |
| Line 6 Helix / HX | A preset file (`.hlx`) made in the page; its structure is not checked against the editor yet: [docs/helix-export.md](docs/helix-export.md) | None: you import the file with HX Edit |
| Other gear that listens to MIDI control changes | You fill in the number (CC) of each knob from its manual. TonePair sends and cannot check. Tested against a simulated device only | A MIDI output (USB or an interface) via Web MIDI |
| No device | The values for any amp, to set by hand | None |

| Browser | Kemper (Web MIDI) | FX100 (Web Serial over Bluetooth) |
|---|---|---|
| Chrome, Edge on a computer | Yes | Yes, version 117 or newer |
| Firefox on a computer | Untested: needs a site-permission add-on it generates, then SysEx permission, over `https` | Untested |
| Safari, and every browser on iPhone and iPad | No | No |

Where a browser cannot send, the page hides the send controls and says why; the rest works. Tone analysis over USB needs Profiler
OS 9 or newer on the Kemper.

**Nothing is saved to a stored preset.** On the Kemper TonePair writes only to the rig you picked, after checking that it is
active. On the FX100 it writes only to the live tone and reads it back. Save on the device to keep a tone.

## Kemper Profiler

1. On the Kemper, set **MIDI Global Channel** to Omni or 1 and turn on **UI to MIDI**. On another channel it ignores the app's
   questions; with UI to MIDI it reports a rig change by footswitch right away.
2. Connect it over USB, close other MIDI programs such as Rig Manager, and press **Connect MIDI**. Allow MIDI devices (SysEx) when
   the browser asks.
3. Pick the rig to edit. **Scan rigs** loads each rig briefly to read its name: put the Kemper in Performance mode, and do not
   scan during a gig.
4. Search for a song, adjust the tone and press **Send to rig**. Leave the rig and knobs alone until the check finishes.
5. **Check per setting** compares what was sent with what the Kemper returns. **Unconfirmed** means there was no usable answer.
   A mismatch gets one retry, after the rig or slot name is confirmed again. A timeout is never sent again.

**Adjust live** asks the rig name again when the last check is more than 2 seconds old. Another rig, no answer or a refused
message stops it. When the Kemper gives no rig names, TonePair checks by performance and slot. That needs UI to MIDI, and live
adjusting is then off. The status after **Load chosen rig** says how the rig was checked.

## Line 6 AMPLIFi FX100

1. Update the FX100 with Line 6 Updater (TonePair refuses firmware older than 1.0.4) and pair it in the computer's Bluetooth
   settings. It accepts one controller at a time: close the AMPLIFi Remote app on your phone or tablet. On a Mac, allow the
   browser under System Settings > Privacy & Security > Bluetooth.
2. Press **Connect over Bluetooth** and choose the FX100. The panel shows the firmware and the live tone.
3. Choose cab and effects on the FX100. TonePair sets Drive, Bass, Mid, Treble and Presence, and mix and on/off of the delay (FX1
   to FX3) and the reverb (FX4).
4. Press **Send to FX100** and open **Check per setting**: sent and returned values, skipped controls and commands without
   confirmation. A mismatch gets one retry on the same live tone.

- **Switch the amp model when sending** (experimental) loads a model that fits the tone type, for one send. Turn the volume down
  first.
- **Adjust live** stops before anything is written when the tone, a model or the place of the delay changed, or when a value
  changed that TonePair did not send. Press **Read tone** to go on.
- On a slow connection, live changes work only after TonePair has learned how the FX100 reports an edited tone: send, choose
  another tone on the FX100 and send again, once per connection. After that, a tone you choose or save on the FX100 needs a new
  send first.

If the FX100 does not connect or a setting is not confirmed, open an issue with the text from **Bluetooth log**.

The FX100 has no MIDI. TonePair speaks the Bluetooth protocol of Line 6's AMPLIFi Remote app, with a TypeScript port of
[Amplifree](https://github.com/zz9pa/Amplifree) reduced to connecting, reading the live tone and editing it. A whitelist
(`COMMANDS_ALLOWED`) leaves out preset saves, preset loads and firmware commands. No browser on iPhone or iPad can open that
connection. The sideload version of the app can, through Apple's ExternalAccessory framework; the App Store version cannot.

## Development

TypeScript in `src/`, built by esbuild into `dist/TonePair.html`. Needs Node.js 22.18 or newer.

```sh
npm ci
npm run build
npx playwright install chromium webkit   # once
npm test                                 # type check, unit tests, build, browser tests with a simulated Kemper and FX100
```

CI runs the tests that a pull request needs, and all of them on `main` ([docs/testing.md](docs/testing.md)). The rules for a contribution, such as adding a song,
are in [CONTRIBUTING.md](CONTRIBUTING.md); the code layout is in [AGENTS.md](AGENTS.md).

**A new device** needs a way in from the browser (Web MIDI, Web Serial or WebUSB), a safe target (the active preset, checked
before writing, or the live tone), and commands that only read and edit live. Implement the `Device` interface
(`src/devices/device.ts`) in `src/ui/devices/` and add it to `DEVICES` in `src/ui/devices/index.ts`. Its protocol goes in
`src/devices/`, which knows nothing of the page.

## Releases

Every push to `main` that passes the tests is released as the next patch: a tag `vX.Y.Z`, `TonePair.html` on the
[Releases](https://github.com/DonnyWeijers/TonePair/releases) page and the image `ghcr.io/donnyweijers/tonepair`. For a minor or
major release, set a higher version in `package.json` and `package-lock.json`. Major means that a device or a stored setting stops
working as before.

## Privacy

Everything runs in the browser, and settings stay in its `localStorage`. Song and artist lookups go to Spotify oEmbed, MusicBrainz
and the iTunes Search API. The full policy, in English and Dutch: [PRIVACY.md](PRIVACY.md). Questions: [SUPPORT.md](SUPPORT.md).

## License

[Apache License 2.0](LICENSE). Contributions are accepted under the same license. The AMPLIFi protocol code is derived from
Amplifree, Copyright 2026 Amplifree contributors, also Apache-2.0: see [NOTICE.md](NOTICE.md).

The license covers the code. The genre tags that TonePair looks up at MusicBrainz are
[CC BY-NC-SA 3.0](https://musicbrainz.org/doc/About/Data_License): non-commercial use, with credit, which the page gives under each
song. TonePair is free, without ads or purchases. A paid version, or one with ads or purchases, first needs an
[agreement with MetaBrainz](https://metabrainz.org/supporters/account-type) or another genre source.

TonePair is an independent tool and is not affiliated with Kemper GmbH, Line 6, Yamaha Guitar Group or Spotify.
