# ToneMatch

A single-page web app for the **Kemper Profiler Stage**: paste a Spotify link (or search by title and artist),
ToneMatch looks up the artist and genre, suggests a tone for your guitar and sends it straight to the rig you
picked on your Stage over USB MIDI. It can also listen along over USB audio to show what a knob change does to the
low, mid and high bands.

The interface is in Dutch.

## Use

Open `ToneMatch-v11.html` in **Chrome or Edge** on Windows or macOS (double-click it, or serve it over HTTPS or
`localhost`), then:

1. Connect the Stage over USB and press **Verbind MIDI**. Allow MIDI devices (SysEx) when the browser asks.
2. Pick the rig to edit (**Scan rigs** reads the rig names; put the Stage in Performance mode, not during a gig).
3. Search for a song, adjust the suggested tone and press **Stuur naar rig**.

Requirements: a browser with Web MIDI and SysEx (Chrome/Edge; Firefox and Safari won't work), a secure context
(`file://`, `https://` or `localhost`), and Profiler OS 9 or newer for the tone analysis.

## What it talks to

Everything runs in the browser; there is no backend. Song and artist lookups go to the Spotify oEmbed endpoint,
MusicBrainz and the iTunes Search API, and the fonts come from Google Fonts. Settings are kept in the browser's
`localStorage`.

ToneMatch is an independent tool and is not affiliated with Kemper GmbH or Spotify.
