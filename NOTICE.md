# Notice

TonePair
Copyright 2026 Donny Weijers and TonePair contributors

Licensed under the Apache License, Version 2.0 (see `LICENSE`).

## Amplifree

TonePair's Line 6 AMPLIFi code (the "Line 6 AMPLIFi FX100: protocol" section of `TonePair.html`) is a
JavaScript port of the AMPLIFi protocol code in Amplifree:

> Amplifree
> Copyright 2026 Amplifree contributors
>
> Licensed under the Apache License, Version 2.0 (see `LICENSE`).

Source: <https://github.com/zz9pa/Amplifree>. Changes: ported from Kotlin to JavaScript (Web Serial instead of
Android Bluetooth) and reduced to connecting, reading the live tone, setting live parameters and, when the player turns
it on, loading an amp model. Preset saves and loads, other model changes, the tuner and preset scanning were left out.

## Fonts

`TonePair.html` contains three fonts, each under the SIL Open Font License, Version 1.1. The license texts are in
`src/fonts/`:

- Inter. Copyright 2016 The Inter Project Authors (<https://github.com/rsms/inter>). `src/fonts/Inter-OFL.txt`
- Space Grotesk. Copyright 2020 The Space Grotesk Project Authors
  (<https://github.com/floriankarsten/space-grotesk>). `src/fonts/SpaceGrotesk-OFL.txt`
- JetBrains Mono. Copyright 2020 The JetBrains Mono Project Authors
  (<https://github.com/JetBrains/JetBrainsMono>). `src/fonts/JetBrainsMono-OFL.txt`

## Trademarks

AMPLIFi, Helix, HX Stomp, HX Edit, Line 6, Yamaha, Kemper and Spotify are trademarks of their respective owners. TonePair is not affiliated
with, endorsed by or sponsored by them; the names only identify the hardware and services it works with.

## Data sources

- Genre tags of artists come from MusicBrainz (<https://musicbrainz.org/>). Tags are supplementary data under the
  Creative Commons Attribution-NonCommercial-ShareAlike 3.0 license
  (<https://creativecommons.org/licenses/by-nc-sa/3.0/>); TonePair uses them unchanged and does not redistribute them.
- Song titles, genres and cover images come from the iTunes Search API. A cover is shown only for the
  chosen song, as a link to that song in Apple Music, with Apple's badge next to it.
- The "Listen on Apple Music" badge is Apple's artwork, used unchanged under its guidelines (`src/badges/README.md`), and not
  under the Apache License. Apple and Apple Music are trademarks of Apple Inc.
- `test/fixtures/reference-songs.json` (test data, not part of the page) contains MusicBrainz artist tags under the
  same CC BY-NC-SA 3.0 license.

## Helix preset files

The `.hlx` preset file of the Line 6 Helix family is not documented by Line 6. TonePair writes it from the structure
that files exported by HX Edit and community tools show (see `docs/helix-export.md`). The model ids and the parameter
defaults in `src/devices/helix/hlx.ts` identify Line 6's models so the editor can read the file; no code, artwork or
model data of Line 6 is included. The names of Line 6's models are shown in the page only to say which model a preset
uses.
