# TonePair

![TonePair: search a song, get a suggested tone, turn the knobs, pick the device](docs/demo.gif)

A single-page web app for guitar multi-effects processors and profilers: paste a Spotify link or search by title
and artist, and TonePair suggests a tone for your guitar and sends it to your device. The interface is in Dutch and
English: it follows your browser's language, and the menu at the bottom of the page switches it.

## Features

- **A tone from a song.** Artist and genre are looked up, the song gets a tone type (clean, edge of breakup, crunch,
  rhythm drive, lead or high gain) and settings on a 0–10 scale, adjusted for the guitar you pick. The card says
  what the suggestion is based on and how sure it is: genre names are weighed against each other (whole words, so
  "pop punk" is not "pop"), a title that says acoustic or unplugged gives a clean start, recordings from before
  1980 get a little less gain, and the tone type you choose for a song is the suggestion the next time.
- **Knobs** to fine-tune it (turn or drag, arrow keys, or the wheel on the knob that has focus; double-click
  resets), with a tip per block on which amp, cab or effect type fits.
- **Send** the tone to the device, or turn on **Live bijsturen** to send every knob change as you make it.
- **Bewaar deze toon** (save this tone): keeps your adjusted tone for the song or for every song by the artist, with the
  guitar and the device it was set on. **Mijn tonen** (my tones) lists them, with rename, copy, delete, and export to
  and import from a [file](docs/tone-file.md). One tone can also be shared as a link or a QR code: the tone is in the link
  itself, nothing is uploaded.
- **Setlists**: songs in order, each with its tone, to step through at a rehearsal or a gig with large buttons, the arrow
  keys or a page-turner pedal. Next only shows the tone, unless you turn on **Stuur onderweg** (send as I go). In the iPhone and iPad app
  the Shortcuts app, Siri and the Action button can do Next, Previous and sending a saved tone; connect the device in the app first.
- **Device choice**: Kemper Profiler, Line 6 AMPLIFi FX100, Line 6 Helix / HX (a preset file to import with HX
  Edit), other gear over MIDI, or no device: the values for any amp, to set by hand. Remembered in the browser.
- **Demo**: a simulated Stage in the connection panel, to try connecting, scanning and sending without hardware.
- **Safe writes.** On the Kemper only to the rig you picked, after checking by name that it is active. On the
  FX100 only to the live tone, read back afterwards to confirm. Nothing is saved to a stored preset.
- **Tone analysis**: listens over USB audio (or the microphone) and compares low, mid and high between two
  snapshots, so you can hear and see what a knob change does.
- **Diagnostics**: MIDI diagnose with a checklist, a MIDI monitor and a Bluetooth log.
- **Hear which song is playing** (the iPhone and iPad app): recognizes the music around you with Apple's ShazamKit and
  gives its tone.
- **iPhone and iPad**: everything except sending.
- One HTML file, no backend, no build step.

## Supported devices

| Device | Status | Connection |
|---|---|---|
| Kemper Profiler Stage (MK1) | Works | USB MIDI (NRPN or SysEx) via Web MIDI |
| Kemper Profiler Head, Rack, Player and the MK 2 models | Should work, not tried on one: [Kemper](https://www.kemper-amps.com/faqs) says every Profiler has MIDI over USB. Run **Diagnose** first; it finds how the model answers. A Player has fewer effect blocks, so some settings can stay unconfirmed | The same |
| Line 6 AMPLIFi FX100 | New in v13.0.0; tested in the browser against a simulated FX100, not yet on the device. The iOS app of 1.x worked with a real one | Bluetooth (SPP) via Web Serial |
| Line 6 Helix / HX | Preset file (`.hlx`) made in the page; structure not yet checked against the editor, see [docs/helix-export.md](docs/helix-export.md) | None: you import the file with HX Edit |
| Other gear that listens to MIDI control changes | You fill in the number (CC) of each knob from its manual. One way: TonePair sends and cannot check. Tested against a simulated device only | A MIDI output (USB or an interface) via Web MIDI |

## Guitars

The suggested tone is adjusted for the pickups of your guitar (on the 0–10 scale), and each tone type gets a tip for
the pickup, tone and volume knobs.

| Pickup type | Adjustment |
|---|---|
| Humbuckers | Gain −0.6, Bass −0.3, Treble and Presence +0.3, Clean/Distortion sense −0.5 |
| Humbuckers, high output | Gain −1, Bass −0.4, Treble and Presence +0.3, Clean/Distortion sense −1 |
| Single coils (vintage) | Gain +0.9, Bass and Mid +0.3, Compressor +0.5, Clean/Distortion sense +0.8, Noise gate +1 |
| Single coils, a little more output | Gain +0.7, Bass and Mid +0.3, Compressor +0.5, Clean/Distortion sense +0.5, Noise gate +1 |
| Single coils, bright bridge pickup | Gain +0.6, Bass +0.4, Mid +0.2, Treble −0.4, Presence −0.3, Compressor +0.5, Clean/Distortion sense +0.5, Noise gate +1 |
| Wide single coils (P90 type) | Gain +0.2, Mid +0.2, Treble −0.2, Compressor +0.3, Noise gate +1 |
| Active pickups | Gain −1.2, Bass −0.3, Compressor −0.5, Clean/Distortion sense −1.2 |

Under **Mijn gitaren** you add your own guitars: a name, the pickup type and whether it is louder or quieter than
usual for its type (±0.5 on Gain and Clean/Distortion sense). They are stored in the browser, and remembered tones
belong to the guitar. The three guitars that versions before this one shipped continue as your own guitars, with the
same adjustments, if you had chosen one or remembered a tone with it.

A pickup type is one entry in `GTR` in `src/tone/data.ts`: a name, the adjustments, a pickup tip per tone type and a note.

## Use

Download `TonePair.html` from the [latest release](https://github.com/DonnyWeijers/TonePair/releases/latest) and open it in **Chrome or Edge** on a computer (double-click it, or serve it over HTTPS or
`localhost`) and pick the device under **Apparaat**.

**Kemper Profiler**

1. Connect the Kemper over USB and press **Verbind MIDI**. Allow MIDI devices (SysEx) when the browser asks.
2. Pick the rig to edit (**Scan rigs** reads the rig names; Performance mode, not during a gig).
3. Search for a song, adjust the tone and press **Stuur naar rig**. Keep the rig and knobs unchanged until the check finishes.
4. Open **Controle per instelling** to compare raw MIDI values for each knob and switch. Both NRPN and SysEx
   writes are checked with SysEx reads. **Onbevestigd** means there was no usable answer. A stable mismatch gets
   one retry after reconfirming the rig or slot name. A timeout never triggers a rewrite. For a position-only
   or performance-only target there are no retries. Hardware support may vary by firmware and loaded effect.
5. The report covers the last full send. Editing the settings clears it. An unsolicited changed parameter
   message from the selected Kemper can disable live sending. Save on the Kemper to keep the tone.
6. **Live bijsturen** asks the rig name again before a write when the last check is more than 2 s old, and only
   the input the rig was confirmed on may answer; another rig, no answer or a refused MIDI message stops live
   sending. Set **MIDI Global Channel** on the Kemper to Omni or 1: on another channel it changes rig, but ignores
   the questions and values of the app. Turn on **UI to MIDI** on the Kemper so it also reports a footswitch rig
   change right away. When the
   Kemper gives no rig names (position or performance-name check), loading a rig needs the Kemper's own performance
   and slot messages, so UI to MIDI must be on, and live sending is not offered: the app cannot ask which slot is
   active. The status after **Laad gekozen rig** says how the rig
   was checked, and warns when the rig name is used more than once.

**Line 6 AMPLIFi FX100**

1. Update the FX100 with Line 6 Updater (TonePair refuses firmware older than 1.0.4) and pair it in the computer's
   Bluetooth settings. Only one device can control the FX100 at a time: close the AMPLIFi Remote app on your phone or
   tablet first. On a Mac, allow the browser under System Settings > Privacy & Security > Bluetooth.
2. Press **Verbind via Bluetooth** and choose the FX100. The panel shows the firmware and the live tone.
3. Keep the current amp or enable **Versterkermodel wisselen bij sturen** for one send. This experimental option
   previews an available model for the tone type. Turn the volume down first. Choose cab and effects on the FX100.
   TonePair sets Drive, Bass, Mid, Treble and Presence,
   and mix and on/off of the delay (a delay or echo model in FX1–FX3) and the reverb (FX4).
4. Press **Stuur naar FX100** and open **Controle per instelling**. The report lists sent and returned values,
   skipped controls, and commands without confirmation. A stable mismatch gets one retry on the same live tone.
   Model loads, rejected commands and missing values are never retried. Save on the FX100 to keep the result.
   Each write leaves at most 1.5 s after an answer with the live tone, and that read may take 5 s at most. The Bluetooth
   log says how long the reads and writes of a send took.
5. While the report is current, TonePair checks FX100 parameter events and rereads the live tone every eight
   seconds. A change to a checked control, tone or model invalidates the report and pauses live edits.
   Use **Lees toon** to refresh before resuming. Local edits and disconnects end the check.
6. During **Live bijsturen** after that, TonePair reads the live tone again before a write when the last read is
   more than 1.5 s old, checked again when the write leaves the queue, and every 5 s while idle. Another tone, amp
   or effect model, or a delay in another FX slot pauses live edits before anything is written; so does a parameter
   event with a value other than the one TonePair sent last (or in the last 3 s).
   When a read takes longer than 1.5 s, TonePair also asks the FX100, less than 0.5 s before each write, whether the tone
   is still the edited one, and reads the tone again after at most 8 s. It learns that answer during a send, and uses it only after the FX100
   answered differently for another tone: send, choose another tone on the FX100 and send again, once per connection. After
   that, live edits need a new send each time you choose or save a tone on the FX100. Without a clear answer they stay off.
   A tone chosen and edited on the FX100 without a message from it is only found by that next read.

If the FX100 doesn't connect or a setting isn't confirmed, open an issue with the text from **Bluetooth-log**.

## Browsers

| Browser | Kemper (Web MIDI) | FX100 (Web Serial over Bluetooth) |
|---|---|---|
| Chrome, Edge on a computer | Yes | Yes, version 117 or newer |
| Firefox on a computer | Untested: needs a site-permission add-on it generates, then SysEx permission, over `https` | Web Serial since 151; Bluetooth ports unknown |
| Safari, and every browser on iPhone and iPad | No | No |

Without a way to send, the page hides the send controls and explains why; search, the suggested tone, the knobs,
*Bewaar deze toon* and the tone analysis still work. Set the values by hand on the device; on an iPad, put the
AMPLIFi Remote app next to TonePair in Split View. The tone analysis
needs Profiler OS 9 or newer on the Kemper; with the FX100, connect it over USB.

## How the FX100 connection works

The FX100 has no MIDI. It is controlled over Bluetooth, like Line 6's AMPLIFi Remote app: ASCII link sync, frames
with a CRC-16, a stream per service (editor and preset library) with flow control, and commands that address
parameters through the symbol table the amp sends on connect. TonePair's code is a JavaScript port of
[Amplifree](https://github.com/zz9pa/Amplifree) (Apache-2.0, tested on an AMPLIFi 150), reduced to connecting,
reading the live tone and editing it. With explicit opt-in, TonePair loads a live Amp model and checks
it before setting knobs. The command whitelist excludes preset saves, preset loads, changes to other models
and firmware commands.

On iPhone and iPad no browser can open that connection. The app in [`ios/`](ios/README.md) has its own SwiftUI screens and
runs the same TypeScript for the tones and the devices. Its sideload version reaches the FX100 through Apple's
ExternalAccessory framework; the App Store version has no FX100 connection.

## Releases

Versions follow [semantic versioning](https://semver.org/): git tags `vX.Y.Z`, with notes on the
[Releases](https://github.com/DonnyWeijers/TonePair/releases) page. Major: a device or a stored setting (such as
remembered artist tones) stops working as before. Minor: a new feature or device. Patch: fixes. CI releases the next patch on pushes to `main`, including documentation changes.
For a minor or major release, set a higher version in `package.json` and update `package-lock.json`.
CI applies the release version in the temporary checkout before testing and publishes the tested HTML and
GHCR image. The latest release tag records the published version. Local builds use `package.json`. v13.0.0 continues the
numbering of the earlier `vNN` files.

## Adding a device

The tone logic is device-neutral; only sending is device-specific. A new device needs a way in from the browser
(Web MIDI, Web Serial or WebUSB), a safe target (the active preset, checked before writing, or the live tone), a map
from TonePair's 0–10 settings to its parameters (hide what it lacks), and read-only plus live-edit commands only.
In code: implement the `Device` interface (`src/devices/device.ts`) in `src/ui/devices/` and add it to `DEVICES` in `src/ui/devices/index.ts`; its protocol goes in `src/devices/`, without the page.

## Development

TypeScript in `src/`, built by esbuild into one file, `dist/TonePair.html`. `npm ci`, then `npm run build`, or
`npm test` for the type check, unit tests, build and browser tests (Playwright, with a simulated Kemper and FX100).
CI runs the same on every pull request. Notes for coding agents: [AGENTS.md](AGENTS.md).

## Privacy

Everything runs in the browser. Song and artist lookups go to the Spotify oEmbed endpoint, MusicBrainz and the
iTunes Search API. The fonts are part of the page. Settings stay in the browser's `localStorage`.
The full privacy policy, in English and Dutch, is [PRIVACY.md](PRIVACY.md); the page shows it under "Privacy".

## License

[Apache License 2.0](LICENSE). Contributions are accepted under the same license. The AMPLIFi protocol code is
derived from Amplifree, Copyright 2026 Amplifree contributors, also Apache-2.0: see [NOTICE.md](NOTICE.md).

The Apache license covers the code, not the genre tags that TonePair looks up at MusicBrainz. Those are
[CC BY-NC-SA 3.0](https://musicbrainz.org/doc/About/Data_License): non-commercial use, with credit, which the page gives
under each song. TonePair is free, without ads or purchases. A paid version, or one with ads or purchases, first needs
an [agreement with MetaBrainz](https://metabrainz.org/supporters/account-type) or another genre source.

TonePair is an independent tool and is not affiliated with Kemper GmbH, Line 6, Yamaha Guitar Group or Spotify.
