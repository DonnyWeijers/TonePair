# TonePair design

How TonePair looks, sounds in words and behaves, on the website, on iPhone and iPad, and on Apple Watch. One shared
part first, then a short part per platform. The boards are in [docs/design/](docs/design/); the review this file came
from is [docs/design-review.md](docs/design-review.md). Where sources disagree: the newest approved board, then this
file, then the plans (`docs/native-app.md`, `docs/ui-architecture.md`), then the code.

The website and the native app share the brand, the words, the data and the main flows. They do not have to share
layout or navigation.

## Shared

### Brand
- TonePair is a tool on a music stand: dark, calm, one warm light. Amber is the only accent. It marks the one main
  action of a screen and the value of a knob, nothing else.
- Three things carry the brand and are drawn by us on every platform: the **dial** (a knob with its value in the
  middle), the **signal chain** (the blocks of the tone in playing order) and the **header tinted from the song's
  cover** (amber when the cover gives no colour). Everything around them is the platform's own.
- The product is called TonePair wherever a user can read it. A device is called by its own name ("Kemper Profiler
  Stage", "AMPLIFi FX100"), never by a nickname.

### Colours
| Role | Dark | Light (native app only) |
|---|---|---|
| Background | `#0b0c0e` | `#f6f4ef` |
| Panel | `#15171b` | `#ffffff` |
| Raised panel, knob face | `#1b1e23` | `#efece5` |
| Text | `#eceae6` | `#17181b` |
| Secondary text | `#a2a6ad` | `#5c6068` |
| Line | `#262a31` | `#dedad1` |
| Accent, fill of the main button | `#f2a93b` | `#f2a93b` |
| Text on the accent | `#1a1206` | `#1a1206` |
| Accent as text or symbol | `#ffcf7a` | `#8a5300` |
| Verified, matched | `#43d68a` | `#12804a` |
| Failed, blocked | `#ff5f4f` (text on dark: `#ff7a6b`) | `#c4321f` |

- The effect colours of the chain (`--fx-*` in `src/style.css`) are the same in both modes; in light they sit on a
  dark dot or border, never as text.
- A state is never colour alone: it has a symbol and a word ("Sent and verified", "Not confirmed").
- Text has a contrast of at least 4.5:1 against its background, 3:1 for text of 24 points and larger.

### Words
- Dutch and English, always both. The texts live in `src/i18n/`; the native app's texts are generated from them, so
  a button has the same words everywhere.
- A button says what it does: "Send to Kemper", "Check my tone", "Save". A send is never hidden behind a symbol.
- Say what happened and what to do next. "Sent and verified" only when the device confirmed it; a one-way send ends
  as "Sent, not checked".
- Sentence case. No exclamation marks. Numbers of a knob as on the device (0 to 10, or the device's own scale).

### Core flows
1. **First tone:** find a song, see the tone, connect the device, send, verified.
2. **Adjust and keep:** change the tone type, the guitar and the knobs, save, find it again in My tones.
3. **Play a setlist:** step through the songs and send each tone.

## iPhone and iPad (native app, iOS 18 or newer)

**Navigation.** The system tab bar: Find, My tones, Setlists. Each tab has its own `NavigationStack`; a tone,
a setlist and the tone check are pushed, with the system's back button and edge swipe. The device is a toolbar button
with its state as a symbol and a word; it opens the device sheet (`.sheet`, medium and large detents). First run is a
full-screen cover with Skip. Nothing asks for a permission before the step that needs it: Bluetooth and local network
when you connect, the microphone when you tap "Hear which song is playing" or "Check my tone".

**The flows as screens.**

| Flow | Screens, in order | Main action | Way back | States |
|---|---|---|---|---|
| First tone | Find, tone, device sheet, tone | Search, then "Send to …" | Back, or drag the sheet down | Searching, results, no result, offline; not connected, looking, connected; sending with progress, verified, not confirmed, failed with "Send the old tone back" |
| Adjust and keep | Tone, guitar sheet, block panel, save sheet, My tones | "Save" | Back; Cancel on a sheet | Changed since saved, saved, name already used, empty My tones |
| Play a setlist | Setlists, a setlist, playing | "Next", "Send" | Back; "Stop" ends playing | Empty setlist, a song without a tone, Send as I go on or off, sending, failed |

**iPad.** `TabView` with `.sidebarAdaptable`. Landscape: the sidebar stays and the tone sits beside it; search results
replace the sidebar's list, so the open tone is not lost. Portrait and windows under about 700 points: the sidebar
hides behind its button. A narrow Split View or Slide Over uses the iPhone layout with its tab bar. The tone check,
failure states and the report are a sheet 540 points wide over the tone.

**Colours.** The table above, as named colours in the asset catalogue with a dark and a light value. The app follows
the system's appearance. The main button is filled amber in both; amber text uses the darker value in light.

**Type.** System text styles only (`.largeTitle` to `.caption`), so everything follows Dynamic Type. Space Grotesk
for the song title and the screen's large title, with `relativeTo:`; JetBrains Mono for a knob's value only, also with
`relativeTo:`. No text under the size of `.caption`; no small capitals in mono for labels.

**Spacing.** The system's list and form margins. Our own views use 4, 8, 12, 16, 24 and 32 points. Corner radius 14
for cards, as on the website. Every touch target is at least 44 by 44 points.

**Components.**

| Need | Use |
|---|---|
| Lists of songs, tones, setlists, settings | `List` with at most two swipe actions (My tones: Setlist and Delete), a context menu for the rest (Share, Export, Rename), `.onMove` for a setlist |
| Search | `.searchable`, results as you type, recent songs and examples when empty |
| Tone type | a `Menu` on a button that shows the current type, with previous and next beside it |
| Rhythm or lead | a segmented `Picker` |
| Device, guitar | a `Picker` or a list in a sheet, each row with name and one line of what it can do |
| Save, share, report | `.sheet` with Cancel and a confirming button in the toolbar; `ShareLink` |
| Delete | swipe or context menu, done at once with Undo in a banner for five seconds; no question first |
| Waiting | `ProgressView`; with a count when the device reports one ("23 of 40") |
| Nothing here yet | `ContentUnavailableView` with one action |
| Symbols | SF Symbols, one meaning per symbol; an icon-only button has a label for VoiceOver |
| Custom: **Dial** | carries the brand and has no system match. Drag, tap the value to type, an adjustable accessibility action. From the first accessibility text size on, a row per knob with minus and plus replaces the dials |
| Custom: **Chain strip** | the tone as blocks in playing order; a block opens its panel. No system control shows order and on/off at once |
| Custom: **Tinted header** | the cover's colour behind the title. Decoration only; the text keeps its contrast without it |

**More.** One sheet for what has no other home, opened from the More button in My tones' toolbar: export and import
of tones, report a problem, the two questions of first run again, privacy, licences and sources (Apple Music,
MusicBrainz, the fonts), the language (in iOS Settings), the app's version.

**Motion.** The system's own transitions for push, sheet and tab. Our own: a dial turns to its new value in 600 ms
with a small overshoot, the chain's blocks light up in order after a send (240 ms each), the verified mark draws once.
With Reduce Motion all three jump to their end state.

**Haptics.** A light tick at each step of a dial. Success when a send is verified, warning when it is not confirmed,
error when it failed. Nothing else: no haptic on navigation or on a tap that the system already answers.

**Widgets and controls.** They show what the app saved and open the app at the right place. None of them sends to a
device or starts a send in the background: a send starts only from a button that says Send, in the app.

| Piece | Families | Shows | A tap |
|---|---|---|---|
| A setlist | small, medium, large; extra large on iPad | name, number of songs, the first songs with their tone type; while playing, the song and the next one | opens the setlist; Start opens it ready to play |
| The knobs of the last tone | small, medium; StandBy | the dials with their values, the song, the tone type, the pickup | opens that tone |
| Control: "Hear which song is playing" | Control Centre, Lock Screen, Action button | its symbol and name | opens the app, listening |

A widget uses the panel colour with the amber tint at the top, system text styles, Space Grotesk for the title and the
dial for values. It follows light and dark, holds on the tinted Home Screen without amber, and is black in StandBy.
Each has an empty state with one action. Left out: a widget for recent tones (it repeats Find), Lock Screen widgets
other than the control, and notifications.

## Website

- Dark only, as today; the tokens are in `src/style.css`. The layout and navigation follow `docs/ui-architecture.md`:
  views, the sheet, the device chip and the action bar.
- **Type.** Space Grotesk for titles, Inter for text, JetBrains Mono for values and small labels.
- **Spacing.** Radius 14 px; the page is one column on a phone and two from 900 px.
- **Components.** The dial, the chain strip and the tinted header as above; the page's own sheet, chips and action
  bar. The action bar never wraps a button's label: when a state chip and two buttons do not fit, the chip goes on
  its own line above them.
- **Motion.** `--t-fast` 150 ms, `--t-base` 240 ms, `--t-slow` 420 ms, `--t-dial` 600 ms; off with
  `prefers-reduced-motion`.
- **Haptics.** None.
- The website stays supported. A change here comes from its own issue, labelled for the web, never from a native
  screen's pull request.

## Apple Watch (watchOS 11 or newer)

One job: **the remote for a setlist that is open on the iPhone.** The iPhone holds the connection to the device and
does every send, with its own checks; the Watch only asks it to.

- **Screens.** One screen: position ("3 of 7"), the song, the tone type, and three buttons: Next (large, amber),
  Send, Previous. The Digital Crown scrolls the setlist to look ahead; it never sends.
- **States.** Send as I go on (shown, turned on only on the iPhone), sending (buttons off), verified, not confirmed,
  iPhone out of reach (buttons off, nothing is queued for later).
- **Always On.** The song and its position, dimmed; no buttons, no progress.
- **Smart Stack.** The iPhone's Live Activity for the playing setlist: song, position, last result. No complication
  and no notification: there is nothing to tell when no setlist is playing.
- **Colours and type.** A black background, as the system asks. Amber for Next only, green and red with a symbol and
  a word for the result. System text styles; Space Grotesk for the song title. The app icon is the iPhone's.
- **Sizes.** Designed at 45 mm, checked at 40 mm and 49 mm; every button is at least 44 points high.
- **Haptics.** Success when a send is verified, failure when it is not. A click on Next and Previous.
- **Left out on purpose.** Search, knobs, the tone check, saving, connecting a device, turning on Send as I go.
