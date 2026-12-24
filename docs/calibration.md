# Calibrating the tone types

`scripts/calibrate.ts` turns labelled recordings into the range each tone type measures in, per input (#14). With those ranges the
tone match can work without a saved tone. The app does not use them yet: that is the next step, once real recordings pass.

```
node scripts/calibrate.ts <folder> --out ranges.json
```

It lists the files it can't use, the rigs still to record, and how often the riffs of a rig it has not seen got the right tone type.
It writes `ranges.json` only for an input that passes. The file holds numbers and tone types, no rig names or sound. Keep the
recordings outside this repository.

## What to record

- **Rigs:** two different rigs or tones per tone type on the Kemper and two on the FX100: 24 in all for one input. A rig counts for one
  tone type.
- **Riff:** the same riff, guitar and pickup every time, 4 to 8 seconds, played twice in two files. Start playing at once.
- **Note** (optional, better for clean against high gain): one ringing note, the same one every time, then a few seconds of silence.
- **Input:** `usb` or `mic`, whichever the ranges are for. They are tested apart, so one is enough. Keep the microphone in one place.
- **Files:** WAV of 16, 24 or 32 bit, below clipping, without effects added by the recorder.

Names say what is in them, with `_` between the parts and none inside a rig's name:

```
<kemper|fx100>_<usb|mic>_<tone type>_<rig>_<1|2|note>.wav
kemper_usb_high-gain_Big Lead_1.wav
kemper_usb_high-gain_Big Lead_note.wav
```

Tone types: `clean`, `edge`, `crunch`, `rhythm-drive`, `lead`, `high-gain`.

## When it is good enough

Each rig is tested with ranges made from the other rigs only. An input passes when no rig is missing, at least 80 % of the riffs get the
right tone type, and every tone type gets at least 60 %. These limits are a first choice of 2026-12-24, not measured: look at them again with the first real
recordings. The ranges hold for the guitar they were recorded with; another kind of pickup needs its own test.

Checked on 2026-12-24 with synthesized sound only: the script measures the same as the analyser in Chromium (bands within
0.001 dB). No recording of a real amp has gone through it.
