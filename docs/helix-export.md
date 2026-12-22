# Helix / HX preset file export (#75)

The second kind of device support: no connection, no write to a device. "Download preset" makes a `.hlx` file in the
page (the share sheet in the iOS app) and the player imports it with HX Edit. Code: `src/devices/helix/hlx.ts` (the
file, no DOM) and `src/ui/devices/helix.ts` (the page side). The `Device` interface has an optional `preset()`; a device with it gets
a download button, no connection pill and no live adjusting, without the UI checking which device it is.

## Where the format comes from

Line 6 does not publish the `.hlx` format. It is JSON, and what is known comes from files exported by the editor:

- `planbnet/hxgen` (`example.hlx`, `data/template.json`): the layout of a generated HX Stomp preset, which is what
  `hlx.ts` follows (device id, `HelixStomp_AppDSPFlow*` flow blocks, three snapshots).
- `ariefs-dev/hx-tools` (`CLAUDE.md`, `tests/fixtures/minimal_preset.hlx`): the amp + cab link (`@cab`), the `@type`
  values per kind of block, and that a snapshot lists every block.

Nothing was copied: the structure is a fact about the file, and ToneMatch writes its own. The model ids (`HD2_...`) and the
default of every parameter are the editor's, as a file has to list them.

## What ToneMatch writes

- Chain: drive (Scream 808), amp + cab, delay (Transistor Tape), reverb (Plate). An effect that is off
  is in the file, switched off, in the preset and in the snapshots. Four blocks and the cab are within the 6 blocks of an HX Stomp.
- A model per tone type (`MODELS` in `hlx.ts`): amp and cab. The effects are the same for all.
- The knobs of the card that exist on these models (`KNOBS`): Drive, Bass, Mid, Treble, Presence, drive Gain/Tone/Level,
  delay Mix/Feedback, reverb Mix/Decay. 0-10 on the page is 0-1 on the model. Every other parameter keeps the model's
  default. Nothing is sent to a device and nothing leaves the page.
- Not set: cab values (the card has no knobs that fit), compressor, modulation, the amp's Master and channel volume.

## Open questions for the owner (before this goes into a release)

1. **Fixture.** `test/fixtures/helix-reference.hlx` is assembled from the community files above, not exported from HX
   Edit. Export one preset from HX Edit with the same kinds of block (drive, amp + cab, delay, reverb), remove personal
   data (name, `modifieddate`), and replace it. The structure test then checks against the editor itself.
2. **Interoperability and trademark**, as for the AMPLIFi (#17): the names "Helix", "HX Edit" and the model names are
   shown in the page and the file only to say what the file is for and which model it uses (see NOTICE.md). The file says
   `"application": "HX Edit"` in its meta, like community generators: the editor may need it, but it is not true. Decide
   whether to keep it, or try `ToneMatch`.
3. **Which device.** The file has the HX Stomp device id. HX Edit converts presets between the Helix family, but this
   is not checked for Helix Floor/LT, and an HX Effects has no amp.
4. **iOS app.** `saveFile` uses `navigator.share` with a file in the app. Not tried in the app's web view; if it is
   not available there, the app needs a native handler that passes the bytes to the share sheet (the app only passes bytes).

## Checklist on a machine with HX Edit (acceptance: "the file imports and the values match the card")

1. Choose "Line 6 Helix / HX (preset file)", search a song, press "Download preset".
2. Import the file in HX Edit. It opens without a message about a damaged or unknown file; the blocks are drive, amp, cab,
   delay, reverb in that order, an effect that is off on the card is bypassed.
3. The amp's Drive, Bass, Mid, Treble and Presence, the drive's Gain/Tone/Level, the delay's Mix/Feedback and the
   reverb's Mix/Decay show the card's value divided by 10 (card 7.5 is 0.75, "7.5" on the editor's 0-10 knob).
4. Repeat for a clean and a high gain tone: the amp and the cab change.
5. Save it to a slot and play: the effects that are on can be heard.
