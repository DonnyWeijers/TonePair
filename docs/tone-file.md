# The tone file

What Export in "My tones" writes and Import reads (`src/tone/tone-file.ts`): one JSON file, `*.tones.json`. It is made
and read in the page; it goes nowhere by itself.

```json
{
 "format": "guitar-tones",
 "version": 1,
 "made": "2026-12-22T14:00:00.000Z",
 "tones": [
  {
   "id": "tmb1x2y30abc",
   "name": "Rehearsal",
   "for": "song",
   "artist": "Dire Straits",
   "song": "Sultans of Swing",
   "guitar": { "type": "sc", "name": "My red one", "output": 1 },
   "device": "kemper",
   "type": "clean",
   "values": { "gain": 1.6, "bass": 4.5, "mid": 5.5, "treble": 6.4, "presence": 5.5 },
   "effects": { "drive": "Green Scream", "mod": null },
   "changed": "2026-12-20T19:30:00.000Z"
  },
  { "for": "artist", "artist": "AC/DC", "guitar": { "type": "hb" }, "type": "crunch", "values": { "gain": 5.2 } }
 ],
 "setlists": [
  {
   "name": "Friday rehearsal",
   "songs": [
    { "artist": "Dire Straits", "song": "Sultans of Swing", "genre": "Rock", "tone": "tmb1x2y30abc" },
    { "artist": "Metallica", "song": "Enter Sandman", "genre": "Metal", "year": 1991 }
   ]
  }
 ]
}
```

| Field | Meaning |
|---|---|
| `format`, `version` | Always `guitar-tones` and `1`. A higher version is refused; a change an older reader would get wrong raises it |
| `made` | When the file was made; optional |
| `id` | Tells the tones of one file apart, for its setlists. An import gives every new tone an id of its own |
| `name` | The player's name for the tone; optional |
| `for` | `song` (then `song` is there) or `artist`: every song by the artist without a tone of its own |
| `guitar` | `type` is a key of `GTR` in `src/tone/data.ts`. `name` and `output` (-1 quieter, 1 louder than usual) only for the player's own guitar |
| `device` | `kemper`, `fx100`, `helix`, `midi` or `manual`. Left out for a tone of before tones had a device: it fits every one |
| `type` | The tone type, a key of `CATS` |
| `values` | 0 to 10 per knob, by the keys of `G` in `src/tone/params.ts`, and `tone` for an amp with one tone knob. A missing knob gets its default |
| `effects` | Only what the player chose: the effect type per block, by its name in `FX_TYPES`; `null` leaves the device's effect as it is |
| `changed` | When the tone was last saved; optional |
| `setlists` | The setlists, each a `name` and its `songs` in order; empty when there are none |
| `songs` | `artist` and `song` (left out: every song by the artist). `tone` is the `id` of a tone in this file; without it the song uses the suggestion, for which `genre` and `year` are there when they are known |

## Import

- Nothing changes until Import is pressed. The file is checked first, as a whole (readable, format, version) and per tone.
- A tone with a value that is not a number from 0 to 10, a key, tone type, device, guitar type or effect that is not
  known, or without an artist, song, guitar or values is left out and named. The others go on.
- A tone is already here when one for the same song or artist, guitar and device is. The same values and name: nothing
  to do. Else the player chooses for all of them: keep mine, use the file, or keep both (the file's goes after mine, so
  the song keeps mine).
- An own guitar with the same name and pickup type is the same guitar; another is added to My guitars.
- A setlist is always added; with a name that is taken it is added as a copy. One with the same name, songs and tones is
  already here. A song keeps its tone, also when that tone was already here: with "keep mine" or "use the file" that is
  the tone here, with "keep both" the one from the file. A tone that was left out leaves its song with the suggestion.
- Extra fields are ignored.

## A tone as a link

"Share with a link" (`src/tone/tone-link.ts`, `src/ui/share.ts`) puts one tone in a link and a QR code (`src/lib/qr.ts`):
the address of the page, `#t=` and ten fields divided by `~`, with a check at the end.

`1~s~Dire%20Straits~Sultans%20of%20Swing~sc~kemper~clean~…~drive.33~Rehearsal~k3x9`

| Field | Meaning |
|---|---|
| `1` | The version; a higher one is refused |
| `s` or `a` | For the song, or for every song by the artist |
| artist, song | URL-encoded; a `~` in a name becomes `-` |
| guitar | The pickup type, a key of `GTR`; the name of the player's own guitar stays out |
| device, tone type | As in the file |
| values | Two characters per knob, ten times the value in base 36, in the order of `LINK_KNOBS`; `--` for none, left out at the end |
| effects | Block and effect type id, such as `drive.33_mod.0` (0: leave the device's effect) |
| name | The player's name for the tone, or empty |
| check | Four characters over everything before; a link that was cut off or changed is refused |

It is turned into the text of a tone file and goes through the same checks. A pasted link works in the search field too,
which is how it gets into the iOS app. Opening a link saves and sends nothing.
