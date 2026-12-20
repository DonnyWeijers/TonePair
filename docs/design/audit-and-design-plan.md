# ToneMatch UI/UX audit and design plan

Written 2026-12-18 with Mobbin references; a copy of the project document, kept here so the repo holds the whole design. The mock-up it refers to is in [mockup/](mockup/), with a screenshot of every board in [screens/](screens/).
ToneMatch’s core loop (song → tone → send) is strong, but on a phone it is buried under device setup, and the result screen shows all \~27 knobs at once with no hierarchy. Fix those two first, then give the app a signature look built on the signal chain and the song’s artwork. Audited v13.5.0 in English, at 1440 px and 390 px wide, with the simulated Kemper Stage.

## Keep

The dark amber look already feels like gear, not a generic app, so the redesign builds on it instead of replacing it.

- **Visual identity.** The amber accent, Space Grotesk headings, JetBrains Mono read-outs and glowing LEDs are distinctive. Keep the palette and type.
- **Real knobs.** Drag, arrow keys, wheel, type a value, double-tap to reset. The best part of the app; it needs better layout, not replacing.
- **Honest result card.** “Genre: Rock. Confidence: high.” plus Apple Music and MusicBrainz sources builds trust. Keep it, just shorter.
- **Pickup tip.** The amber tip box (neck humbucker, tone 6–7, volume 7–8) is the most useful text on the page.
- **Safety and verification.** The per-setting check table and the demo Stage are rare in this category. Make them easier to find, not more prominent.

## Findings

Four issues block the core loop; the rest are polish. Each row says where it shows up and the fix it points to.

### P1: fix first

| # | Issue | Where | Fix direction |
| --- | --- | --- | --- |
| 1 | On a phone, the search box starts about 880 px down. Connection (Output, Input, Channel, Protocol, demo, diagnose) and Choose a rig fill the first two screens. | 390 px; `.side{order:-1}` below 1050 px in `src/style.css` | Search first, always. Device setup becomes a status chip that opens a sheet. |
| 2 | The result screen is one long column: 6 tone-type chips, 7 guitar chips, tip, My guitars, help text, 9 knob groups with about 27 knobs, then a note. Nothing says which knobs matter for this song. | Result card, both sizes | Lead with a short summary (tone type, amp tip, the 5 core knobs, Send). Everything else goes under Fine-tune. |
| 3 | English UI still shows Dutch on the main path: the primary button “Stuur naar rig”, “Geen rig gekozen”, “— kies een rig —”, “Nog niet gescand.”, the search status “Klaar. Pas aan…”, and the note under the knobs. | Header pill, send bar, rig card, status lines | Move the device-module texts into `src/i18n/` (already planned in AGENTS.md). Do the send-bar and rig texts first. |
| 4 | The sticky send bar sits over the content with no space reserved. On desktop it covers the EQ and Cabinet knob labels; on a phone it is two full-width buttons covering about a fifth of the screen, over the pickup tip. | Send bar | One compact bar: primary Send, secondary Save as an icon, the status inside the bar. Reserve its height at the bottom of the card. |

### P2: structure

| # | Issue | Where | Fix direction |
| --- | --- | --- | --- |
| 5 | Guitars are picked by pickup type (7 chips). People think “my Strat”, not “single coils, a little more output”. My guitars is a closed section further down. | Guitar row | Show your own guitars first as one selector; pickup types live in the add-guitar sheet. |
| 6 | Connection shows expert fields (ports, channel, NRPN/SysEx) before anything is connected. The demo, the best way to try the app, is a small switch under them. | Connection card | One Connect button with a 3-step pairing sheet and a “Don’t see your device?” help panel. Ports and protocol under Advanced. Demo as a visible “Try without a device” link. |
| 7 | The header pills (MIDI, Audio, rig) only show status and can’t be tapped. On a phone they wrap to a second row. | Top bar | One device chip (“Kemper · Rig 3 Plexi” with an LED) that opens the connection sheet. |
| 8 | The empty state is a passive 3-step list. Recent songs are hidden in a closed section. | Below search | Recent songs with artwork and a few example songs as one-tap chips, like music search screens. |
| 9 | Tone analysis is always on the page, with an empty table of dashes before audio is open. | Below result | Its own tab or sheet (“Listen”); show the band table only after audio is open. |
| 10 | Knob groups are in a fixed order (Input, Amplifier, EQ, Cabinet, Drive, Compressor, Modulation, Delay, Reverb) that is not the signal order, so it is hard to learn where things are. | Knob groups | Order and label the groups as a signal chain (see Design direction). |

### P3: polish

| # | Issue | Fix direction |
| --- | --- | --- |
| 11 | The knob help text (“Turn a knob or drag…”) shows every time. | Show it once as a hint over the first knob, then hide it. |
| 12 | After Send, success is a line of grey text. | A clear sent state in the bar: green LED, “Sent · 27 of 27 verified”, tap for the check table. |
| 13 | The cover art is a 78 px square (48 px on phones, hidden under 390 px); the song is the hero of the screen but looks like a list row. | A larger song header tinted by the artwork (see Design direction). |

## Design direction

Make the screen read like a guitarist’s own rig: the song sets the mood, the signal chain organizes the knobs, and the device sits quietly in a chip until you need it. Five moves, each with the apps that do it well.

1. **Song-tinted header (signature).** A large artwork header whose glow takes its colour from the cover, with the tone type as a big label (“Clean · tight and clear”). Every song then looks different, which no tone app does today. References: [Apple Music album page](https://mobbin.com/screens/a62b360d-6991-4cf4-95e8-ba527e704fc8?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp), [Suno song page](https://mobbin.com/screens/47f36c97-3401-4715-ae3f-ec8353a63cf3?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp), [YouTube Music now playing](https://mobbin.com/screens/82d51ac4-9f5e-4d72-b6b5-8d34f788726b?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp).
2. **Signal chain strip (signature).** A horizontal row of small pedal icons in signal order (Gate → Drive → Amp → EQ → Cab → Mod → Delay → Reverb). Each shows on/off with its LED; tapping one opens that block’s knobs below. It doubles as navigation and teaches signal flow. The tool row in [Apple Photos Adjust](https://mobbin.com/screens/75d7aa74-5770-4c83-a4b5-8afd6555ae7f?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp) and the tabs in [Unfold](https://mobbin.com/screens/e32f526c-2d35-40d4-b0b1-a70bd5e1183c?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp) and [Depop](https://mobbin.com/screens/855df8ee-56dd-4d89-a396-d4a8c6f713e7?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp) show the same pattern: one row of tools, one control set open at a time.
3. **Summary first, fine-tune second.** Under the header: the pickup tip, the 5 core amp knobs (Gain, Bass, Mid, Treble, Presence) and Send. The strip and the other \~22 knobs sit under it. Deezer’s [equalizer](https://mobbin.com/screens/c40634d1-126d-4416-baa8-f43e4aa77c45?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp) shows a named preset with prev/next arrows under the controls: the same idea fits stepping through tone types.
4. **Device as a chip and a pairing sheet.** One chip in the header with an LED and the device and rig name. Tapping it opens a sheet with three numbered steps and a live “Looking for your Stage…” state, plus a “Don’t see your device?” checklist. References: [Phantom hardware connect](https://mobbin.com/flows/46dec262-06ff-49b1-8fef-1f2e82245197?tab=screens&utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp), [WHOOP pairing](https://mobbin.com/flows/381a9375-b5c7-45fa-b2de-bf0872f17b6f?tab=screens&utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp), [Solflare Connect Ledger](https://mobbin.com/flows/4e0d598d-e87b-4986-b39b-7d5853daf78b?tab=screens&utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp), and [Google Home device tiles](https://mobbin.com/screens/2e24550f-ded1-432a-8da7-6470a509196d?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp) for the status line (“On · 100%”).
5. **A first run that asks two questions.** Which device (Kemper, FX100, none) and which guitar, as big cards with one line each, then straight to search. Saves the user from finding Device and My guitars on their own. References: [Duolingo onboarding](https://mobbin.com/flows/ac9d2f58-868d-4fd3-a79c-9655ce6b1522?tab=screens&utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp) and [Brilliant onboarding](https://mobbin.com/flows/30231b26-5284-4891-b613-193a16c55b2e?tab=screens&utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp) (level cards), and [Duolingo’s real-instrument mode](https://mobbin.com/flows/f801f2b5-a4e3-4529-82ea-615237d3de52?tab=screens&utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp) for a song list with artwork.

Search itself follows music apps: recent songs with artwork and a clear-all, as in [Deezer search](https://mobbin.com/screens/b6ca9d85-c0b8-4c4a-8878-f4e2d0ac8bc6?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp) and [YouTube Music search](https://mobbin.com/screens/d414da52-6a21-48ca-ac64-643095588178?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp), and result rows with a second line, as in [SoundCloud](https://mobbin.com/screens/56f9a5b4-12e4-472a-a217-6fb660fb8250?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp) and [Epidemic Sound](https://mobbin.com/screens/abbf5abd-f8c9-4365-afc5-220df666e2b3?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp). For ToneMatch that second line can be the tone type it will suggest (“Dire Straits · Clean”).

All of this fits the project rules: plain HTML, CSS and TypeScript, one output file, both languages.

## Tone match indicator

A live “does my guitar sound right” meter is feasible against a tone you saved, needs new reference data to work against a tone type, and is not feasible against the song recording itself.

| Compare with | Feasible | Why |
| --- | --- | --- |
| A tone you saved for this artist or song | Yes, now | `src/tone/measure.ts` already measures five bands (80 Hz to 10 kHz), the spectral centroid, crest, decay and noise, and `compare()` and `advice()` already say what differs and which knob to try first. The new part is a live, rolling version and a score. |
| The tone type’s target (Clean, Crunch…) | Later | The app itself says how each tone type should measure “has not been established yet” and needs recordings from both devices. Once those exist, the same meter works without a saved tone. |
| The original song | No | ToneMatch has no song audio: no backend, Spotify gives none, and the guitar sits in a full mix with vocals and drums. Separating it would need a large model, which breaks the one-file, no-dependency rule. |

**Design.** A full-screen meter opened from “Check my tone” on the suggested tone. A ring of 60 LED ticks around the album art fills to the match percentage and changes colour: orange “Not there yet”, amber “Close”, green “Matched”. Below it, five band meters show what you play now against a line for your saved tone, in dB, and one “Try first” button names the knob to turn (“Treble −1”). At Matched, the button becomes “Remember this tone”. Check my tone becomes the main button in the action bar once a send is verified, in the same place on iPhone, iPad and the web; the meter opens full screen on iPhone and in the right pane on iPad and the web.

**Honesty rules.** The screen always says what it compares with. “Matched” means the difference is within your own playing’s variation, which `measure.ts` already works out from two takes. Only measurements are stored, never sound, as today.

## Flows and motion

One main flow runs from a song to a matched tone, and motion follows the guitar signal from input to output. Both are drawn on the [Flows and motion page of the mock-up](https://claude.ai/artifact/LENaZqUrbtugBt25atAdy7).

**Flow rules.** Search is always first and setup never blocks it. Nothing is sent before the rig name is confirmed (Kemper) or the live tone is read (FX100). Every send ends in a visible verified or unconfirmed state. Tone match loops on “Try first, then Recheck”, but after 3 tries without a match it stops asking and offers Keep this tone, Save as mine or Other tone type. Every action has an error exit with a retry (see Failure states and accessibility).

| Token | Duration | Used for |
| --- | --- | --- |
| fast | 150 ms | Press, hover, chip select, a value change |
| base | 240 ms | Crossfades, switching a block, closing a sheet |
| slow | 420 ms | Screen changes, opening a sheet, the song header |
| dial | 600 ms | Knobs and the match ring settling on a value |

**Six signature animations.** Song to tone (cover grows into the header), knobs dial in (overshoot, 60 ms apart), signal chain lights up in signal order, send and verify (a pulse travels to the device chip, which turns green), tone match settles (one glow at the goal, never a loop), and sheets. With Reduce Motion on, every screen drops its animations and transitions, not only the motion specimens.

## Failure states and accessibility

Every action has a designed way out, drawn on the [Failure states page of the mock-up](https://claude.ai/artifact/LENaZqUrbtugBt25atAdy7). Each says what happened and what still works, gives one main button that fixes or retries, and always a second way out.

| State | Main button | Other ways out |
| --- | --- | --- |
| No search results | Pick a tone type myself | Did you mean…, search tips |
| Offline | Try again | Recent songs and saved tones still work |
| Microphone blocked | Open Settings | Try again, skip the check |
| Send not confirmed (some settings read back different) | Send the 2 again | Keep as it is, show all 27 |
| Device lost during send | Reconnect and send all | Device help, send the old tone back |
| Browser without Web MIDI or Web Serial | Set the knobs by hand | Copy the link for Chrome |

**One main button per state.** On the suggested tone the action bar holds Send to Rig 3 until a send is verified, then Check my tone takes its place and the send result shrinks to a small “Sent · 27 verified” chip. The device chip sits top right on all three sizes.

**Accessibility.** Knobs are real sliders for keyboards and screen readers: they take focus, arrow keys step 0.1, Shift and Page Up/Down step 1, Home and End go to 0 and 10, and they announce “Gain, 1.4 of 10”. Small grey text moves from #8b8f97 to #a2a6ad (about 7:1 on the card colour). Focus shows an amber outline, and errors are announced with role=alert.

## Plan

Design comes before code: one clickable mock-up of the new screens gets reviewed first, then the work ships in three releases.

1. **Design (no code).** A clickable mock-up of the new screens for iPhone, iPad and the web: first run, home and search, the suggested tone with song header, signal chain strip and core knobs, the device sheet, and the tone match meter. Review and adjust it before anything is built.
2. **Release 1: fixes (findings 1, 3, 4, 9).** Search first on phones, the remaining Dutch texts in the catalogues, a compact send bar that reserves its space, tone analysis hidden until opened. Small, low risk, a minor version bump.
3. **Release 2: structure (findings 2, 5, 6, 7, 10, 11, 12).** Summary plus Fine-tune, signal chain strip, guitar selector, device chip and pairing sheet with Advanced fields, the sent state. The knobs and device code stay as they are; this is layout and new UI around them.
4. **Release 3: identity (findings 8, 13 and the first run).** Song-tinted header, example and recent songs on the home screen, the two-question first run, the iPad split view.
5. **Release 4: tone match.** The live meter against a saved tone, built on `measure.ts`. Tone-type targets follow once reference recordings exist.

Every release keeps the existing Playwright and axe tests green and adds the new texts in Dutch and English.

## Mobbin references

| App | Screen or flow | Used for |
| --- | --- | --- |
| Apple Music | [Album page](https://mobbin.com/screens/a62b360d-6991-4cf4-95e8-ba527e704fc8?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp) | Artwork-tinted song header |
| Suno | [Song page](https://mobbin.com/screens/47f36c97-3401-4715-ae3f-ec8353a63cf3?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp) | Warm, art-led header with action pills |
| YouTube Music | [Now playing](https://mobbin.com/screens/82d51ac4-9f5e-4d72-b6b5-8d34f788726b?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp) | Large art, title, action pills |
| Apple Photos | [Adjust](https://mobbin.com/screens/75d7aa74-5770-4c83-a4b5-8afd6555ae7f?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp) | One tool row, one control open at a time |
| Unfold | [Effects editor](https://mobbin.com/screens/e32f526c-2d35-40d4-b0b1-a70bd5e1183c?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp) | Tabs over a bottom control panel |
| Depop | [Adjust photo](https://mobbin.com/screens/855df8ee-56dd-4d89-a396-d4a8c6f713e7?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp) | Segmented control for one setting at a time |
| Deezer | [Equalizer](https://mobbin.com/screens/c40634d1-126d-4416-baa8-f43e4aa77c45?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp) | Named preset with prev/next under the controls |
| Phantom | [Connect hardware wallet](https://mobbin.com/flows/46dec262-06ff-49b1-8fef-1f2e82245197?tab=screens&utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp) | 3 numbered steps, searching state |
| WHOOP | [Pairing a device](https://mobbin.com/flows/381a9375-b5c7-45fa-b2de-bf0872f17b6f?tab=screens&utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp) | Pairing-mode check and connecting animation |
| Solflare | [Connect Ledger](https://mobbin.com/flows/4e0d598d-e87b-4986-b39b-7d5853daf78b?tab=screens&utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp) | “Don’t see your device?” checklist sheet |
| Google Home | [Devices](https://mobbin.com/screens/2e24550f-ded1-432a-8da7-6470a509196d?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp) | Device tile with a one-line status |
| Duolingo | [Onboarding](https://mobbin.com/flows/ac9d2f58-868d-4fd3-a79c-9655ce6b1522?tab=screens&utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp) | Short first-run questions as big choices |
| Duolingo | [Music (real piano)](https://mobbin.com/flows/f801f2b5-a4e3-4529-82ea-615237d3de52?tab=screens&utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp) | “Needs a real instrument” intro, song list |
| Brilliant | [Onboarding](https://mobbin.com/flows/30231b26-5284-4891-b613-193a16c55b2e?tab=screens&utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp) | Level cards with a short description |
| Deezer | [Search](https://mobbin.com/screens/b6ca9d85-c0b8-4c4a-8878-f4e2d0ac8bc6?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp) | Recent searches with artwork |
| YouTube Music | [Search](https://mobbin.com/screens/d414da52-6a21-48ca-ac64-643095588178?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp) | Recent plus browse tiles |
| SoundCloud | [Search results](https://mobbin.com/screens/56f9a5b4-12e4-472a-a217-6fb660fb8250?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp) | Result rows with a second line |
| Epidemic Sound | [Search results](https://mobbin.com/screens/abbf5abd-f8c9-4365-afc5-220df666e2b3?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp) | Rows with genre and BPM metadata |

Searches on iOS and web found no guitar amp or tone-editor apps on Mobbin, so the knob layout borrows from photo and audio editors.
