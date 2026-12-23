# UI architecture for the redesign

The agreed structure for releases 2 to 4 of the redesign (#77), decided in #78. Each issue builds the section named
for it under [Pull requests](#8-pull-requests). The [mock-up](https://claude.ai/artifact/LENaZqUrbtugBt25atAdy7) is
the reference for layout; where it and the device code disagree on device behaviour, the code's safety rules win.
This note describes what to build, not what exists: a name marked *new* is not in the code yet.

## 1. What stays fixed

- One HTML file, no framework, no runtime dependency, no backend. Texts in both catalogues.
- The device code decides what is sent and when. The redesign moves controls and adds UI around them; it does not
  change `prepareTarget()`, the send paths, `COMMANDS_ALLOWED` or any timing.
- No device checks in the UI. The UI asks `dev()` (`src/ui/devices/index.ts`) and renders what it answers.
- **Element ids are a contract.** The device modules, `src/ui/native.ts` and `src/ui/shell.ts` find their controls by
  id, and a send disables them by id and makes containers `inert` (`sendAll` in `src/ui/devices/kemper.ts`, `fxSend` in
  `src/ui/devices/fx100.ts`). A control that moves keeps its id, its element type and its meaning (`value`,
  `checked`, `disabled`, `hidden`). Before moving or removing an element, search `src/` and `test/` for its id. The
  ones a send or the native bridge depends on: `devSel`, `midiBtn`, `testBtn`, `outSel`, `inSel`, `ch`, `proto`,
  `demo`, `fxBtn`, `fxReadBtn`, `fxChangeAmp`, `rigSel`, `matchBtn`, `selBtn`, `autoRig`, `scanBtn`, `rigList`, `cat`,
  `gtr`, `live`, `sendBtn`, `saveBtn`, `goBtn`, `groups`, `catChips`, `gtrChips`, `sendStatus`, `midiStatus`,
  `fxStatus`, `scanSt`, `verificationReport`, `checkRows`, `checkNote`, and per knob `k_<key>` and `o_<key>`. Three
  need care:
  - `result`: its `hidden` means "there is no suggestion yet" to `kemper.ts`, `shell.ts` and `result.ts`. It keeps
    that meaning. Views are switched with `data-view` (section 2), never by hiding `#result`.
  - Both send paths lock the search box with `$('goBtn').closest('section')`. The search box keeps a `<section>`
    around it, or the pull request that changes it gives both lock lists an id instead.
  - `syncTop()` and `applyDevice()` in `shell.ts` write the three header pills (`ledMidi`, `pillMidiT`, `ledAudio`,
    `rigPillT`, `ledRig`) and `emptyState`. #86 replaces the pills and rewrites both in the same pull request.
- **Moved markup stays in the document.** A sheet's content is part of `src/index.html` and is shown or hidden; it is
  not created when the sheet opens. Lookups and listeners made at start-up keep working.
- **Everything that changes the tone is locked during a send.** Today every knob, block switch, slot choice and effect
  type choice is inside `#groups`, which both send paths make inert. That stays: the summary's core knobs and the
  block panels (section 6) are both inside `#groups`. Any other new control that changes the tone (the tone type's
  previous and next, the guitar selector, the chain strip, "Try first") goes inside a container the send already
  makes inert (`groups`, `catChips`, `gtrChips`), or is added to the lock list of both send paths in the same pull
  request. Either way an e2e check shows it cannot be used while a send runs.

## 2. Screen model

Seven views. The page shows one of them, or two side by side on a wide screen.

| View | Shows | Enters when |
|---|---|---|
| `first-run` | Two questions: device, guitar | First open with nothing stored (#90) |
| `home` | Search, recent songs, example songs | Start; Back from `tone` |
| `library` | Two tabs: the saved tones (open, rename, copy, delete, export, import; #135) and the setlists (#136) | "My tones" or "Setlists" on `home` |
| `set` | One setlist: its name, the order, add and remove songs, Start | A setlist in `library` |
| `setlist` | Playing it: the song and its values in large type, Previous, Next, Send | "Start" in `set` |
| `tone` | Song header, summary, fine-tune, action bar | A song, a tone type or a saved tone is chosen |
| `match` | Tone match meter | "Check my tone" (#96) |

- **No router.** The view is one attribute, `data-view` on `<body>`, written only by `show(view)` in `src/ui/view.ts`
  (*new*, #90). All views are sections of `src/index.html`; CSS decides which are visible. Until #90 the page
  keeps today's rule (`#result` hidden until there is a suggestion).
- **History without URLs.** One module owns the history, `src/ui/nav.ts` (*new*, lands in #84 for the sheet; #90 adds
  views). An entry's state is `{ view, sheet }`, pushed with `history.pushState` and no URL change, so it works from
  `file://` and in the app's web view. There is one `popstate` listener for the page. It applies the state it lands
  on: it closes the open sheet when `sheet` is empty, then shows `view` if that differs. It never opens a sheet, so
  Forward cannot reopen one. `show()` pushes an entry only when the view changes; a new song while on `tone` replaces
  the entry. A reload starts at `home`, as today. `tone` and `match` get a Back control in their header, because the
  app has no browser Back.
- **One column or two panes.** Two panes from `min-width: 900px`: iPad landscape and desktop windows. Below that, and
  so in iPad portrait, narrow Split View and Stage Manager windows, one column. Media queries cannot read a custom
  property, so `900px` is written out in `src/style.css`; script that needs it asks `wide()` in `view.ts`.

| View | One column | Two panes |
|---|---|---|
| `first-run` | Full screen | Full screen, cards side by side |
| `home` | Full screen | Left pane; the right pane shows the empty state |
| `library` | Full screen, replaces `home` | Left pane, replaces `home`; the tone stays right |
| `set` | Full screen, replaces `library` | Left pane, replaces `library`; the tone stays right |
| `setlist` | Full screen, replaces `set` | Both panes: the songs left, the one that plays right |
| `tone` | Full screen, replaces `home`, `library` or `set` | Right pane; what was left stays left |
| `match` | Full screen, replaces `tone` | Right pane, replaces `tone`; `home` stays left |

- Two panes are CSS grid on the same markup (#91). No element is moved by script when the width changes.
- The action bar belongs to `tone`: fixed to the bottom of the screen in one column, to the bottom of the right pane
  in two. Its height is reserved (`--bar-h`, section 7), so it covers nothing.
- Sheets (section 3) are not views. They open over any view. On a wide screen a sheet is a centred card, not a pane;
  this corrects the wording of #91, which puts the device sheet in the right pane.

## 3. Sheet

One module, `src/ui/sheet.ts` (*new*, lands with its first user in #84), on the native `<dialog>` element with
`showModal()`. The page already uses a dialog for the knob value (`#editValue`). The browser then gives the focus
trap, Escape, the dimmed backdrop, the top layer and focus back to the opener; the module adds the rest.

```ts
export type SheetId = 'device' | 'guitar' | 'check' | 'listen' | 'save' | 'import';
/** Opens the sheet; another open sheet closes first. `at` scrolls to and focuses a part of it. */
export function openSheet(id: SheetId, at?: string): void;
export function closeSheet(): void;
export function openedSheet(): SheetId | null;
```

Markup, one per sheet: `<dialog class="sheet" id="sheet-<id>" aria-labelledby="…">` with a heading, a "Done" button
and a scrolling body.

- **Close** with Done, Escape, a tap on the backdrop, or Back. Opening pushes one history entry through `nav.ts`
  (section 2), whose `popstate` listener closes the sheet; the other ways to close call `history.back()`, so entries
  do not pile up. Dragging the sheet down (#94) is an extra, never the only way.
- **Layout.** Below 900 px a bottom sheet: full width, at most 92% of the viewport height, above the safe area. From
  900 px a centred card, at most 560 px wide.
- **Motion.** Open `--t-slow`, close `--t-base` (section 7). With reduced motion it appears and disappears at once.
- **Sends.** An open sheet neither pauses nor cancels a send. Controls a send disables are disabled by id wherever
  they sit, and the sheet may be closed while a send runs.
- **Users.** `device` (#86), `guitar` (add a guitar, #84), `check` (the check table that is `#verificationReport`
  today, #88), `listen` (tone analysis, #88; #79 makes it a closed section first).
- The knob value dialog stays its own dialog and may open on top of a sheet.

## 4. Device chip and sheet

**Decision (owner, 2026-12-18): in the iOS app the native bar and sheet stay, and the page hides its own chip and
sheet.** The native screen was added for App Review guideline 4.2 and the app has not been reviewed yet. On the web
the page shows the chip and the sheet.

**As built (#86, #127).** The web part went first; the native sheet followed with the steps, help, rig picker and More
settings. Two additions: the state has `busy` (the native pickers are disabled while a send, scan or read runs) and
`more` (whether the page's sheet has anything for this device), and in the app the page's sheet keeps the status line of
part 2, because Diagnose writes its result there.

### One state, two renderers

`connectionState()` and `connectionAction()` in `src/ui/connection.ts` are what the native bar and sheet read and press,
and the only source for both renderers:

- **Web:** `src/ui/chip.ts` renders the chip in the page header (top right at every width: LED, device, target)
  and opens `sheet-device`.
- **App:** `ios/TonePairWeb/Sources/ConnectionView.swift` renders the native bar (the chip) and the native sheet from the
  same state. `native.ts` keeps only the bridge.

The header's three pills (MIDI, Audio, rig) become this one chip. The audio lamp moves to the Listen sheet.

`sheet-device` holds the existing controls of the Connection and Choose a rig cards, by their ids, in these parts:

1. **Device:** the device choice (`devSel`).
2. **Connect:** the device's numbered steps, its connect button (`midiBtn`, `fxBtn`) and its status line.
3. **Help:** "Don't see your device?".
4. **Demo:** `demo` and its note.
5. **Target:** `rigSel` with its tools (`selBtn`, `matchBtn`, `autoRig`, the scan with `pFrom`, `pTo`, `scanBtn` and
   `rigList`), and `fxReadBtn` for the FX100.
6. **Advanced,** a closed `<details>`: ports, channel, protocol, `testBtn` (Diagnose) and the monitors and logs.

The side column goes away. `fxChangeAmp` and `fxPreview` are send options, not connection: they stay in `tone`, as
static markup next to the fine-tune panels and outside `#groups`. `buildKnobs()` rebuilds `#groups` from a string, so
anything placed inside it loses the listeners made at start-up, here the one that shows the amp change warning.

### What the app shows

| Part | Web | App |
|---|---|---|
| Chip | Page header | Native bar; the page hides its chip |
| 1 to 4: device, connect, help, demo | `sheet-device` | Native sheet; hidden in the page |
| 5: target | `sheet-device` | Native sheet: a picker for the rig. `sheet-device`: the picker's `rigSel` and its tools |
| 6: Advanced | `sheet-device` | `sheet-device` |
| First run (#90) | Page view | Page view; nothing native |

- The native sheet gets a "More settings" row. It closes the native sheet and asks the page to open `sheet-device`.
  In the app that sheet shows parts 5 and 6 only; parts 1 to 4 are hidden with the existing `.in-app .web-only` rule.
  There is one place to connect and one place to choose a device.
- `openDevice(at?)` in `chip.ts` is the only code that knows the difference: on the web it calls `openSheet('device')`,
  in the app it posts `{ op: 'openConnection' }` to `tmApp`, except for `openDevice('target')`, which opens
  `sheet-device` at part 5 in both. The action bar and the first run call `openDevice()`.
- The first run is a page view in the app too. Its device cards call `connectionAction({ op: 'device', id })`, which
  goes through the `devSel` change, so the old device is released and the new one applied as today. They do not call
  `chooseDevice()` directly.
- The send pulse of #94 ends at the top edge of the page in the app; the native bar turns green from the state.

### Additions to the bridge

All additive. The page is bundled with the app (`ios/setup.sh`), so both sides change in the same pull request.

```ts
interface ConnectionState {            // existing fields stay
  link: Link;                          // section 5
  steps: { title: string; body: string }[];   // the numbered steps for this device, in the page's language
  help: string[];                      // "Don't see your device?"
  targets: { id: string; label: string }[];   // rigs to choose from; empty when the device has none
  targetId: string;
}
type ConnectionAction =                // existing actions stay
  | { op: 'target'; id: string }       // dev().chooseTarget(id)
  | { op: 'more' };                    // opens sheet-device
// page to app, handled in PageBridge (PageView.swift): { op: 'openConnection' } opens the native sheet
```

`Device` gains the members behind these fields, so `connection.ts` holds no device knowledge and Swift holds no device
text: `steps()` and `help()` (catalogue texts), `targets()`, `target()` and `chooseTarget(id)`. The Kemper answers
them from `rigSel` and its scanned rigs; the other devices have no targets. `chooseTarget()` and the existing `device`
and `demo` actions return `false` and change nothing while a send runs or the control is disabled: setting `rigSel`
from script works even when it is disabled, and the send's own guard would then stop the send partway.

`Device` also gains `busy()`: whether a send, scan or diagnosis runs (the Kemper's `busy`; the FX100's `sending`, a running read of the tone and
queued live writes, `FX.changing`). It
is the one answer to "does a send run" in #86, before the bar's `Sent` exists. `connectionAction()` and `usable()` ask
it, and so does the page's own `demo` switch: today it is in neither send path's lock list and reloads the page, which
would drop a running send without a word. #86 makes it refuse while `busy()`.

### To fix in #86

`usable()` in `native.ts` decides whether a control can be pressed from whether it is drawn (`getClientRects()`). In
the app the controls will sit in a closed dialog and are never drawn, so the native Connect and demo would stop
working. Decide it from `disabled`, the chosen device and whether a send runs instead. `mobile-app.spec.ts` ("the native connection screen
gets the page state and acts through the page") covers this and must pass with the sheet closed.

## 5. Action bar

One bar at the bottom of `tone`: one main button, a status line (`#sendStatus`, moved into the bar), a result chip
after a send, and secondary actions as small buttons (Save, Adjust live).

### Inputs

The bar renders two reported facts. It never reads status texts or CSS classes.

```ts
/** Reported by the device. New member of Device: link(). */
export type Link =
  | 'none'      // no device chosen, or this browser cannot send (canSend() is false)
  | 'off'       // not connected
  | 'target'    // connected, but no target chosen yet (Kemper: no rig chosen)
  | 'ready';

/** Reported by the send path, kept in src/ui/action.ts (new). */
export type Sent =
  | { kind: 'idle' }
  | { kind: 'sending' }
  | { kind: 'verified'; ok: number }
  | { kind: 'unconfirmed'; ok: number; total: number; kept: boolean }
  | { kind: 'stopped'; written: number; total: number };   // a started send ended without a read-back

export type ActionState = 'none' | 'off' | 'target' | 'ready' | 'sending' | 'verified' | 'unconfirmed' | 'lost';
export function actionState(link: Link, sent: Sent): ActionState;   // pure, unit tested in #88
```

`actionState` takes the first row that applies:

| # | When | State |
|---|---|---|
| 1 | `sent` is `sending` | `sending` |
| 2 | `sent` is `stopped` with `written > 0` | `lost` |
| 3 | `link` is `none`, `off` or `target` | the same name |
| 4 | `sent` is `verified` | `verified` |
| 5 | `sent` is `unconfirmed` | `unconfirmed` |
| 6 | otherwise | `ready` |

`target` is an addition to the states listed in #78: a connected Kemper with no rig chosen cannot send, and the bar
must say so instead of offering Send. Only a device with targets reports it. The FX100 never does: connecting reads
the live tone, and every send reads it again first.

### One main button per state

| State | Main button | It does | Also in the bar |
|---|---|---|---|
| `none` | Check my tone | Opens Listen (#88), later `match` (#96) | The values are set by hand; the chip opens the device sheet |
| `off` | Connect | `openDevice()` | |
| `target` | Choose a rig (text from the device) | `openDevice('target')` | |
| `ready` | Send to *target* | `dev().send()` | Save, Adjust live |
| `sending` | Disabled, shows progress | Nothing; a send cannot be cancelled today, and stays so | |
| `verified` | Check my tone | Opens Listen, later `match` | Green chip "Sent · 27 of 27 verified" opens the check sheet |
| `unconfirmed` | Send again | `dev().send()` | Amber chip "25 of 27 confirmed" opens the check sheet; Keep as it is |
| `lost` | By `link`: Send again (`ready`), Choose a rig (`target`), Connect (`off`, `none`) | `dev().send()`, `openDevice('target')`, `openDevice()` | Red notice with how many settings landed; Send the old tone back |

- "Keep as it is" sets `kept`. The chip stays amber and the main button becomes Check my tone.
- "Send the old tone back" (#88) is offered only when the device read the values before the send started, and it
  is a guarded send like any other. Today only the FX100 path reads first. It keeps those values over a repeat that also
  stops partway, and offers nothing once the amp model was switched: that replaces settings TonePair does not send.
- "A browser that cannot send" is not a bar state. It is a failure card (#88) whose main button chooses the manual
  device; the bar is then in `none`.

- **As built (#88, part 1).** The bar is `src/ui/bar.ts`. Each job has its own button, so `sendBtn` only ever sends:
  `sendBtn`, `linkBtn` (Connect, Choose a rig) and `checkBtn`, which is always there and steps back to a small button
  when it is not the main one. The full text of a verified send and "Send again" (the same tone once more) are in the
  check sheet. An attempt that writes nothing does not clear `lost`.

- **As built (#88, part 2).** `showFailure()` in `src/ui/fail.ts` fills a card: `searchFail` (no results, offline, search
  out of reach), `mvFail` and `audFail` (the audio input: blocked, none, taken or gone) and `noSend` (a device this browser
  or app cannot reach). While `noSend` shows, its button is the main one and `checkBtn` steps back. "Did you mean" is a
  loose MusicBrainz search. "Pick a tone type myself" shows the card for what was typed, which also stands in for the artist.
  Listen is `sheet-listen`, opened by `listenBtn` under the tone and by "Measure my tone" in the match.
  In the app, Open Settings posts `{ op: 'openSettings' }` to `tmApp`.

### How the state changes

- `Link` changes when the device reports it. `Device` gains `link()`, answered from state each module already keeps
  (Kemper: MIDI access, ports and the chosen rig; FX100: `off` until it is connected and ready, then `ready`; manual:
  `none`).
  The modules call the existing `notifyTop()` when it changes.
- `Sent` is written by four functions in `src/ui/verification.ts`, called from the existing send paths. The order
  matters, because both paths call `clearReport()` when a send starts and the Kemper path calls it again when a send
  fails (`warnChanged()`):
  - `sendStarted()` (*new*): called once a send really starts, after the path's early returns ("connect first", "busy")
    and after its own `clearReport()`. Sets `sending`.
  - `showReport(rows, …)`: the read-back. Sets `verified` when every row that was sent matches, else `unconfirmed`.
    Rows the device skipped on purpose get `skipped: true` (*new* field of `CheckRow`, #88), do not count and are
    named on the chip ("2 not on this tone"). Today the FX100 marks them `matches: false`, which would make every such
    send `unconfirmed`.
  - `sendStopped(written, total)` (*new*): called in the `catch` of the send path, after the path's own clean-up. Sets
    `stopped`. `written` counts every write that went out, counted before its answer is awaited, an FX100 amp model
    change included: a write that was sent but not confirmed may still have landed. With
    `written` 0 the bar returns to the state of `link` and shows the device's message ("nothing was sent").
  - `clearReport()`: sets `idle` only from `verified` or `unconfirmed`. It never touches `sending` or `stopped`. The
    device modules already call it through `invalidateCheck()` on every edit, new suggestion and device change, so
    "each change clears the last check" needs no new code.
- Every send that called `sendStarted()` ends in exactly one `showReport()` or `sendStopped()`. A unit test in #88
  walks the orders above, and an e2e per device checks that a failed send does not leave the bar on `sending`.
- `stopped` with `written > 0` (`lost`) is cleared only by the next `sendStarted()`, or by `sendReset()` (*new*), which
  the device calls from `release()`. Nothing else clears it: not a knob, and not another rig, which the Kemper also
  picks by itself after a send and on a new suggestion. The device may be part old, part new until a send verifies.

### Safety rules for the bar

- **A send starts only from a press on a button whose label says Send**, and always through `dev().send()`, which
  checks the rig by name (`prepareTarget()`) or reads the FX100's live tone first. The bar never calls anything below
  `Device`.
- **Nothing is sent after a reconnect by itself.** The mock-up's "Reconnect and send all" is two presses: Connect,
  then Send again. Correction to #88.
- **"Send the 2 again" is a full guarded send** unless the device offers `resend()` (*new*, optional member of
  `Device`), which sends only what did not read back, through the same guards. A device leaves it out where a retry
  is not safe (Kemper position and performance-name modes).
- The bar shows "verified" only from a read-back. A partial send says how many settings landed.
- Colours: red (`--hot`) only when the device may be half changed or access is blocked, amber (`--accent`) for
  partial results, grey (`--mute`) for nothing found, green (`--ok`) for verified. State is always text too.
- **Playing a setlist** (`src/ui/play.ts`) puts each song on the tone card, which is out of view then, and has a Send
  button of its own: `sendTone()` in `bar.ts`, the same send as the bar's. Previous and Next only show. With "Send as I
  go" on they send too and say so ("Send next"). It is off at every start, asks first with the target's name, and turns
  itself off when the link is not `ready`, the target is another one, a send does not end verified or the setlist ends
  (`autoOff()` in `action.ts`). It is not offered for a target the page cannot follow (`targetFixed()`: the Kemper's
  "active rig"). While a send runs the whole view is inert and a key is ignored, not kept for later.
- `#sendStatus` is a live region (#79). The bar announces a state change once and does not move focus.

## 6. Signal chain

One list, `src/tone/chain.ts` (*new*, #84). A block is a knob group: the ids are the keys of `G` in
`src/tone/params.ts`, so there is no second mapping.

```ts
export type BlockId = 'in' | 'cmp' | 'drive' | 'amp' | 'eq' | 'cab' | 'mod' | 'dly' | 'rev';
/** Guitar to speaker. */
export const CHAIN: readonly BlockId[] = ['in', 'cmp', 'drive', 'amp', 'eq', 'cab', 'mod', 'dly', 'rev'];
/** The summary's knobs, in order. */
export const CORE: readonly string[] = ['gain', 'bass', 'mid', 'treble', 'presence'];
/** The blocks this device has, in signal order. */
export const chainOf = (groups: Record<string, Group>): BlockId[] => CHAIN.filter((id) => id in groups);
```

- **Order.** Gate, compressor, drive, amp, EQ, cab, modulation, delay, reverb. The mock-up's strip has eight blocks;
  the compressor is the ninth, because the Kemper has that group. A device shows the blocks it has: `chainOf(dev().groups())`.
- **Users.** The strip and its panels (#84), the order of the knob groups (`buildKnobs()` in `src/ui/knobs.ts` walks
  `chainOf()` instead of the object's key order), and manual mode's chain in words (#74, carried by #72), which also filters on
  `REC[category].on`.
- **On and off.** A block with a switch (`Group.fx`) is on when `on[id]` is; the others are always on. The LED's state
  is also in the button's accessible name.
- **One knob, one element.** Each knob is in the page once, found by `data-k`. The summary shows the `CORE` knobs the
  device has; a block's panel shows the block's other knobs. Both are inside `#groups` (section 1). A block whose knobs are all in the summary (EQ) shows its
  tip and moves focus to the summary.
- **Names.** A block's name is its `Group.t`. The strip's short label is a catalogue key, `chain.<id>`.
- **Test** (#84): `CHAIN` holds every key of `G` once, so a new group cannot be left out of the strip.
- **Slots.** On a device whose blocks have a slot (Kemper), the strip follows the chosen slots: `chainOrder()` puts A to D
  after the input and X and MOD after the stack (#110). A new slot moves the block in the strip. `CHAIN` is the order
  for a device without slots.

## 7. Tokens

All in the `:root` block at the top of `src/style.css`, grouped under a comment per kind.

| Token | Value | For | Added by |
|---|---|---|---|
| `--mute` | `#a2a6ad` (was `#8b8f97`) | Small grey text, about 7:1 on the card | #79 |
| `--focus` | `var(--accent)` | `:focus-visible{outline:2px solid var(--focus);outline-offset:2px}` on every control | #79 |
| `--bar-h` | Height of the action bar plus `env(safe-area-inset-bottom)` | Bottom padding of `tone`, so the bar covers nothing | #79 |
| `--t-fast` | `150ms` | Press, hover, chip select, a value change | #84 |
| `--t-base` | `240ms` | Crossfades, switching a block, closing a sheet | #84 |
| `--t-slow` | `420ms` | View changes, opening a sheet, the song header | #84 |
| `--t-dial` | `600ms` | Knobs and the match ring settling | #84 |
| `--ease` | `cubic-bezier(.2,0,0,1)` | Default | #84 |
| `--ease-in` | `cubic-bezier(.22,1,.36,1)` | Things that enter | #84 |
| `--ease-knob` | `cubic-bezier(.34,1.56,.64,1)` | Knobs only (overshoot) | #84 |
| `--tint` | `var(--accent)`, set per song on the header | Header glow (#91) | #91 |
| `--fx-*` | Effect category colours, as Rig Manager and the Profiler's stomp LEDs use them: `--fx-dist` red, `--fx-dyn` cyan, `--fx-mod` blue, `--fx-eq` yellow, `--fx-time` green, `--fx-stack` for input, amp and cab | A block's `--c`: its name, top edge and power LED in the panel. Only blocks: buttons, chips and focus stay amber | #110 |

- #79 runs before this note is used; if it named a token differently, its name stands and this table is corrected.
- New CSS uses the tokens, never a literal duration. #94 replaces the literals in today's rules (`.1s`, `.2s`, `.3s`).
- Motion is display only. Script never waits for a transition or an animation to end; a value and what is sent are
  set at once.
- Reduced motion is one rule at the end of `src/style.css`. It stops transitions today and animations after #79. New
  animations rely on it and add no rule of their own.
- Sheets sit in the browser's top layer, so they need no `z-index`. The action bar sits below the top bar (`z-index`
  20).

## 8. Pull requests

One pull request per issue, in the order of #77. An issue that names a possible split (#84, #88) splits only if the
pull request grows too large to review.

| Order | Issue | Builds from this note | New modules | Needs |
|---|---|---|---|---|
| 5 | #84 Result card | Sections 3, 6, 7: summary, strip and panels, guitar selector with the `guitar` sheet, motion tokens | `src/tone/chain.ts`, `src/ui/sheet.ts`, `src/ui/nav.ts` | #79 |
| 6 | #86 Device chip and sheet | Section 4 and the new `Device` members | `src/ui/connection.ts`, `src/ui/chip.ts` | #84, #40 |
| 7 | #88 Action bar | Section 5; `check` and `listen` sheets; failure cards | `src/ui/action.ts` | #86 |
| 8 | #90 Home and first run | Section 2: `data-view`, views in `nav.ts`, `first-run` and `home` | `src/ui/view.ts`, `src/ui/first-run.ts` | #84 (built before #86) |
| 9 | #91 Header and two panes | Section 2: the 900 px grid; `--tint` | `src/ui/tint.ts` | #90 |
| 10 | #94 Motion | Section 7 | | #91 |
| 11 | #95 Match score | Nothing in this note: pure logic on `src/tone/measure.ts` | `src/tone/score.ts` | |
| 12 | #96 Match meter | Section 2: the `match` view; section 5: Check my tone | `src/ui/match.ts` | #95, #88, #91 |

Corrections to #77 and its issues:

1. **#84 carries the sheet.** Its add-guitar sheet is the first user, so `sheet.ts`, `nav.ts` and the motion tokens land there
   and #86 and #88 reuse them. If #84 splits, the guitar selector with the sheet is the second half and still lands
   before #86.
2. **#86 adds read-only members to `Device`** (`link()`, `steps()`, `help()`, `targets()`, `target()`) and
   `chooseTarget()`, which sets `rigSel` as the user would, plus `busy()`, and extends the native sheet in Swift. It changes no send
   or connect code. `ios.yml` compiles the Swift; the native sheet itself needs a look on a device (#18).
3. **#88 has one more state** (`target`) and turns "Reconnect and send all" into two presses (section 5). It adds
   `sendStarted()` and `sendStopped()` calls to both send paths and `sendReset()` to `release()`; they report, and
   change nothing that is sent.
4. **#91:** the device sheet is a centred card on wide screens, not a pane (section 2).
5. **#95 can start now.** It has no UI and depends on nothing in releases 2 and 3; building it next to them shortens
   the path to release 4.
6. Versions as in #77: the last pull request of each release sets the next minor version in both package files.

## 9. Tests

- **Safety specs keep their assertions.** `app.spec.ts` (the Kemper tests), `fx100.spec.ts` and the refusal tests in
  `mobile-app.spec.ts` find controls by id, and ids are a contract (section 1). When a control moves into a sheet the
  test opens the sheet first, through one helper `openDevice(page)` added to `test/e2e/fixtures.ts` in #86. A diff in
  these files beyond that helper call needs a reason in the pull request.
- **New behaviour goes in new spec files,** so pull requests do not edit the same file. A file with `mobile` in its
  name runs in WebKit, any other in Chromium (`playwright.config.ts`).
- Every pull request adds its new surface (an open sheet, each bar state, a new view) to the axe loop in
  `a11y.spec.ts` and one English assertion to `english.spec.ts`.

| Issue | Changes in existing specs | New files |
|---|---|---|
| #84 | `app.spec.ts`: guitar and tone type steps use the new selector and previous/next; `mobile.spec.ts`: "manual tone controls fit…"; `touch.spec.ts` only if the knob markup changes | `test/unit/chain.test.ts`, `test/e2e/result.spec.ts` (with: summary and panel controls are inert during a send, on both simulators), `test/e2e/sheet.spec.ts` (focus trap, Escape, Back, Forward, reduced motion) |
| #86 | `openDevice(page)` in `fixtures.ts`, called where a test connects, scans or starts the demo (`app`, `fx100`, `mobile`, `mobile-app`); `mobile-app.spec.ts`: native state with the sheet closed, the new fields and actions, and `target`, `device` and `demo` refused during a send; `app.spec.ts`: the web `demo` switch cannot be used during a send | `test/e2e/device-sheet.spec.ts` (390 and 1440 px), `test/e2e/mobile-app-device.spec.ts` |
| #88 | Send status assertions move to the bar where the text changed; `mobile.spec.ts`: "a wide verification report…" opens the `check` sheet; `tonecheck.spec.ts` opens the `listen` sheet | `test/unit/action.test.ts` (every row of both tables in section 5, and the order of the four `Sent` writers), `test/e2e/actionbar.spec.ts` (with: a failed send never leaves `sending`, per device), `test/e2e/failures.spec.ts`; failures the simulators lack go into `test/mocks/` |
| #90 | `fixtures.ts`: `open()` starts with a returning profile, so existing tests skip the first run | `test/e2e/home.spec.ts`, `test/e2e/mobile-firstrun.spec.ts` |
| #91 | None expected; at 390 px the layout is unchanged | `test/unit/tint.test.ts`, `test/e2e/layout.spec.ts` (390, 1180×820, 1440×900; Back) |
| #94 | None | `test/e2e/motion.spec.ts` (reduced motion: no running animations, values correct at once) |
| #95 | None | `test/unit/score.test.ts` with the fixtures of `measure.test.ts` |
| #96 | None | `test/e2e/match.spec.ts`, built on the fixtures of `tonecheck.spec.ts` |
