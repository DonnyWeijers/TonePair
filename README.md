# ToneMatch

A single-page web app for guitar **multi-effects processors and profilers**: paste a Spotify link (or search by
title and artist), ToneMatch looks up the artist and genre, suggests a tone for your guitar and sends it straight
to the preset you picked on your device. It can also listen along over USB audio to show what a knob change does
to the low, mid and high bands.

The interface is in Dutch.

## Supported devices

| Device | Status | How ToneMatch talks to it |
|---|---|---|
| Kemper Profiler Stage (MK1) | Works | USB MIDI (NRPN or SysEx) through Web MIDI |
| Line 6 AMPLIFi FX100 | Not yet: [what it needs](#line-6-amplifi-fx100) | Bluetooth serial (SPP) through Web Serial |

## Use (Kemper Profiler Stage)

Open `ToneMatch-v12.html` in **Chrome or Edge** on Windows or macOS (double-click it, or serve it over HTTPS or
`localhost`), then:

1. Connect the Stage over USB and press **Verbind MIDI**. Allow MIDI devices (SysEx) when the browser asks.
2. Pick the rig to edit (**Scan rigs** reads the rig names; put the Stage in Performance mode, not during a gig).
3. Search for a song, adjust the suggested tone and press **Stuur naar rig**.

Requirements: a browser with Web MIDI and SysEx, a secure context (`file://`, `https://` or `localhost`), and
Profiler OS 9 or newer for the tone analysis. Chrome and Edge work. Firefox (desktop) has Web MIDI too, but asks to
install a site-permission add-on it generates itself and then asks again for SysEx; it needs the page over `https`
and is untested with a Stage. Safari has no Web MIDI.

## iPhone and iPad

The page works on iPhone and iPad (Safari or any other browser), but it **can't send** a tone there:

- **Works:** searching a song, the suggested tone and its knobs (drag with a finger), *Onthoud voor artiest*, and the
  tone analysis (USB audio from the Stage into an iPad, or the microphone). Set the suggested values by hand on the
  device.
- **Doesn't work:** sending to the Kemper. Safari has no Web MIDI, and every browser on iOS uses Safari's engine, so
  the MIDI panel only explains this and the send button is hidden. A third-party iOS browser that adds Web MIDI
  (such as *Web MIDI Browser*) might work, but is untested.
- **AMPLIFi FX100:** not from a web page on iOS either: iOS browsers can't open Bluetooth serial devices, and on iOS
  only native apps can talk to such accessories.

Checked in WebKit (the engine of Safari) with iPhone and iPad emulation: no horizontal scrolling, no zoom-in on the
input fields, touch-draggable knobs, and the MIDI panel moves below the tone on narrow screens.

## Adding a multi-effects processor

The tone logic is device-neutral: song → genre and artist → tone type (clean, edge of breakup, crunch, rhythm drive,
lead, high gain) → settings on a 0–10 scale (gain, bass, mid, treble, presence, compressor, delay and reverb mix,
and so on), adjusted for the guitar you picked. Only the last step, sending, is device-specific. A new device needs:

1. **A way in from the browser.** Web MIDI (USB or DIN MIDI with CC, NRPN or SysEx), Web Serial (USB serial or a
   paired Bluetooth SPP device) or WebUSB. A device that only an official phone app can control needs that app's
   protocol first.
2. **Target selection.** Pick the preset to write to and check it is the active one before sending. On the Kemper
   this is the rig name over SysEx. Never write to whatever happens to be loaded.
3. **A parameter map.** Each ToneMatch setting maps to the device's parameter address and value range. Settings the
   device lacks are hidden, and device-only settings keep their current value. On the Kemper, Definition, Clarity
   and Power sag exist; most modelers have none of these.
4. **Model choice, where the device needs it.** A Kemper rig carries its own amp profile, so ToneMatch only turns
   knobs. A modeler such as the AMPLIFi also needs an amp, cab and effect model per tone type.
5. **Safety.** Edit the live tone only. Saving to a stored preset needs a backup of that slot first and a read-back
   afterwards. Never send firmware or update commands.

## Line 6 AMPLIFi FX100

Not supported yet. What it takes, as far as public information goes (December 2026):

- **No MIDI.** The FX100 has no MIDI ports, and its USB port carries only audio and firmware updates; Line 6 has
  said there is no computer interface for controlling it
  ([forum, 2015](https://line6.com/support/topic/16252-how-to-change-fx100-tones-in-while-in-usb-recording-mode),
  [2016](https://line6.com/support/topic/11820-amplifi-fx100-and-usb-midi-to-pc)). Its tones are edited with the
  AMPLIFi Remote app over Bluetooth, and Line 6 has ended support for the Android version.
- **Bluetooth serial protocol.** The app talks over Bluetooth Classic SPP with a layered binary protocol: an ASCII
  link sync, frames with a CRC-16, a message router, a stream layer and RPC commands for editing and for the
  preset library. There is no encryption. Parameters are addressed by index into a symbol table that the device
  sends when it connects. The FX100 shares this protocol with the AMPLIFi 75/150/TT/30, with its own product id
  (`0x200003`) and symbol table.
- **Reachable from the browser.** Chrome and Edge 117+ on desktop can open a paired Bluetooth SPP device with Web
  Serial (`navigator.serial.requestPort` with `allowedBluetoothServiceClassIds`). Pair the FX100 in the operating
  system's Bluetooth settings first. Firefox has had Web Serial since version 151 (May 2026), but whether it opens
  Bluetooth serial ports is unknown. Safari and iOS can't do this.
- **Existing work to build on.**
  [Amplifree](https://github.com/zz9pa/Amplifree) (Android, Apache-2.0) implements the protocol, including live
  parameter edits and preset saves, and is tested on an AMPLIFi 150.
  [ReAmpliFi](https://github.com/gbsimon/ReAmpliFi) (browser, Web Serial) has a detailed protocol description and a
  JavaScript library, but is untested on hardware and has no licence, so its code can't be reused without the
  author's permission. Neither has been tested with an FX100.
- **Work in ToneMatch.**
  1. A JavaScript port of the link, stream and editor layers (from Amplifree, with attribution), behind the same
     "send" interface the Kemper code uses.
  2. An FX100 parameter map built from the symbol table the device sends (amp drive, bass, mid, treble, presence,
     compressor, delay and reverb mix), plus an amp, cab and effect model per tone type.
  3. The FX100's tones as the target list, and live edits only in the first version (no stored-preset writes).
  4. Refuse to connect to firmware that the official app would force-update. Update the FX100 to its latest
     firmware with Line 6 Updater first.
- **Testing needs the device itself:** pair it, read the device info, then change one parameter at a time. If the
  FX100 turns out to differ from the AMPLIFi 150, a Bluetooth capture of the official app helps (an Android
  HCI snoop log).
- **Tone analysis.** The FX100 is also a USB audio interface, so the listen-along panel may work with it as the
  input (Windows may need Line 6's driver). Untested.

## What it talks to

Everything runs in the browser; there is no backend. Song and artist lookups go to the Spotify oEmbed endpoint,
MusicBrainz and the iTunes Search API, and the fonts come from Google Fonts. Settings are kept in the browser's
`localStorage`.

ToneMatch is an independent tool and is not affiliated with Kemper GmbH, Line 6, Yamaha Guitar Group or Spotify.
