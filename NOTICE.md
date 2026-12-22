# Notice

ToneMatch (the iPhone and iPad app is called TonePair)
Copyright 2026 Donny Weijers and ToneMatch contributors

Licensed under the Apache License, Version 2.0 (see `LICENSE`).

## Amplifree

ToneMatch's Line 6 AMPLIFi code (the "Line 6 AMPLIFi FX100: protocol" section of `ToneMatch.html`) is a
JavaScript port of the AMPLIFi protocol code in Amplifree:

> Amplifree
> Copyright 2026 Amplifree contributors
>
> Licensed under the Apache License, Version 2.0 (see `LICENSE`).

Source: <https://github.com/zz9pa/Amplifree>. Changes: ported from Kotlin to JavaScript (Web Serial instead of
Android Bluetooth) and reduced to connecting, reading the live tone and setting live parameters. Preset saves and
loads, model changes, the tuner and preset scanning were left out.

## Fonts

`ToneMatch.html` contains three fonts, each under the SIL Open Font License, Version 1.1. The license texts are in
`src/fonts/`:

- Inter. Copyright 2016 The Inter Project Authors (<https://github.com/rsms/inter>). `src/fonts/Inter-OFL.txt`
- Space Grotesk. Copyright 2020 The Space Grotesk Project Authors
  (<https://github.com/floriankarsten/space-grotesk>). `src/fonts/SpaceGrotesk-OFL.txt`
- JetBrains Mono. Copyright 2020 The JetBrains Mono Project Authors
  (<https://github.com/JetBrains/JetBrainsMono>). `src/fonts/JetBrainsMono-OFL.txt`

## Trademarks

AMPLIFi, Helix, HX Stomp, HX Edit, Line 6, Yamaha, Kemper and Spotify are trademarks of their respective owners. ToneMatch is not affiliated
with, endorsed by or sponsored by them; the names only identify the hardware and services it works with.

## Data sources

- Genre tags of artists come from MusicBrainz (<https://musicbrainz.org/>). Tags are supplementary data under the
  Creative Commons Attribution-NonCommercial-ShareAlike 3.0 license
  (<https://creativecommons.org/licenses/by-nc-sa/3.0/>); ToneMatch uses them unchanged and does not redistribute them.
- Song titles, genres and cover images come from the iTunes Search API. A cover is shown for the chosen song and
  the recently chosen songs, as a link to that song in Apple Music with a text link next to it.
- `test/fixtures/reference-songs.json` (test data, not part of the page) contains MusicBrainz artist tags under the
  same CC BY-NC-SA 3.0 license.

## Helix preset files

The `.hlx` preset file of the Line 6 Helix family is not documented by Line 6. ToneMatch writes it from the structure
that files exported by HX Edit and community tools show (see `docs/helix-export.md`). The model ids and the parameter
defaults in `src/devices/helix/hlx.ts` identify Line 6's models so the editor can read the file; no code, artwork or
model data of Line 6 is included. The names of Line 6's models are shown in the page only to say which model a preset
uses.
