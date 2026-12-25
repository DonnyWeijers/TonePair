# Roadmap: priorities, order and dependencies

What to build first, for people and agents. The issues hold the detail; this page holds the order. Set on
2026-12-20 with MoSCoW, scoped to **the first App Store release (v1, #16)**.

**Open on 2026-12-25:** #18 (the owner's checks and the submission), #158 (the switch to 2.0, waits for the owner's tests on
real devices) and #14 (tone-type targets: built, waits for the owner's recordings, see [calibration.md](calibration.md)). #16, #47 and #148 are
lists, with nothing to build in the issue itself.

## Picking the next issue

1. Take the open issue with the lowest pick number below whose blockers are all closed.
2. Use the model and effort its **Models** line names (the table per tool is in #77). One pull request per issue.
3. Read `AGENTS.md`, [ui-architecture.md](ui-architecture.md) and the boards for that issue in
   [design/](design/README.md) before changing the UI.
4. Merge by squash once the review has passed and CI is green, then close the issue (`Closes #N` in the pull request).

Each issue carries the same information: a `P1-must`, `P2-should`, `P3-could` or `P4-wont-v1` label, a priority
line at the top, and GitHub's own "blocked by" links.

## v1

| Pick | Issue | Priority | Blocked by | Why this priority |
|---|---|---|---|---|
| done | #40 Device safety and paced live writes (draft pull requests #64 and #67) | Must | | A live edit must never reach a rig the player did not pick. Goes before any new connection UI. |
| done | #84 Result card: summary, signal chain strip, guitar selector | Must | | Fixes the largest usability problem (27 knobs in one column) and lands the sheet and chain the later issues use. Can be built next to #40. |
| done | #86 Device chip and pairing sheet | Must | #84, #40 | Connecting is the first thing a new user and an App Store reviewer do. |
| done | #88 Action bar, sent state and failure states | Must | #84, #86 | Every send must end in a clear state, and every failure needs a way out. |
| done | #90 Home and first run | Should | #84, #86 | A better start, but search already works without it. |
| done | #91 Song-tinted header and two panes for iPad and web | Should | #84 | The look that sets the app apart and the iPad layout; the one-column layout works until then. |
| done | #95 Tone match score (logic) | Should | | The headline new feature. Pure logic with no blockers, so it can be built at any time next to the others. |
| done | #96 Tone match meter (screen) | Should | #95, #88 | Opens from "Check my tone" in the action bar. The tone check of today stays until it lands. |
| done | #94 Motion | Could | #84, #86, #88 | Polish on screens that must exist first. |
| 10 | #18 Owner decisions, accounts and checks on a device, then submit | Must | #84, #86, #88, #40 | Only the owner can do these. The decisions (name, artwork badge, free or paid) can be made at any time. |

#16 (App Store v1) and #77 (redesign) are tracking issues: nothing to build there. #16 is done when #18, #40 and #77
are closed.

All of the above is in v1, by the owner's decision of 2026-12-18. MoSCoW adds what gives way if v1 runs late:
the could issue first, then the should issues from the bottom up. Moving one out of v1 is the owner's call.

## Won't have in v1

In this order afterwards. Each keeps its `v1.1+` label.

| Pick | Issue | Blocked by |
|---|---|---|
| done | #70 Song knowledge: a curated table of songs | #84 |
| done | #72 Manual mode: your own amp's knobs | #84 |
| done | #73 Rhythm and lead parts | #84 (better with #70) |
| done | #75 Preset file export | |
| 15 | #14 Tone-type targets for the tone match | #95, #96, and recordings from both devices |
| done | #135 Saved tones: per song, a My tones list, export and import | |
| done | #136 Setlists: Previous and Next, and Send as I go | #135 |
| done | #51 Report a problem: a text the player reads and shares, no reporting service | |
| done | #49 Hear which song is playing (ShazamKit, app only); the song Apple Music plays (#199) and iCloud sync (#200) came from #47 | |
| done | From #47: other Kemper models, shortcuts for setlists and saved tones, one tone as a link or QR code (#48), other gear over MIDI; none tried on real gear yet | #135, #136 |
| 18 | #149 Native app 1: Swift package, shared data and texts, vectors and CI | |
| 19 | #150 Native app 2: tone rules and song search | #149 |
| 20 | #151 Native app 3: Kemper engine on CoreMIDI | #150 |
| 21 | #152 Native app 4: saved tones, setlists, files, the move of 1.x data | #150 |
| 22 | #153 Native app 5: shell, first run, Find and the tone screen | #152, #164 |
| 23 | #154 Native app 6: device sheet, Send, Adjust live, failure states | #151, #153 |
| 24 | #155 Native app 7: My tones, setlists, Shortcuts, song recognition, report a problem | #154 |
| 25 | #156 Native app 8: tone check, match meter, tuning loop | #154 |
| 26 | #157 Native app 9: FX100 | #154 |
| 27 | #158 Native app 10: parity, the owner's tests, the switch to 2.0 | #155, #156, #157, #168, #170, #171 |
| 28 | #164 Native app: the smallest Xcode project, colours, fonts, three tabs | #149 |
| 29 | #165 Native app, Find | #164, #150 |
| 30 | #166 Native app, the tone screen | #165, #152 |
| 31 | #167 Native app, the device sheet | #166, #151 |
| 32 | #168 Native app, first run | #167 |
| 33 | #169 Native app, My tones | #166, #152 |
| 34 | #170 Native app, More | #169 |
| 35 | #171 Native app, iPad layout | #166 |
| 36 | #172 A playing setlist as a Live Activity | #155 |
| 37 | #173 Apple Watch: the remote for a setlist | #172, #155 |
| 38 | #179 Native app, widget: a setlist on the Home Screen | #155 |
| 39 | #180 Native app, widget: the knobs of your last tone, also in StandBy | #166 |
| 40 | #181 Native app, control: "Hear which song is playing" | #155 |

#148 tracks the native app (TonePair 2.0): native screens, with the website's own logic behind them. **Building started on
2026-12-23**, in a few pull requests that each close several of these issues: the table is in
[native-app.md](native-app.md), section 7, and it replaces the order of picks 18 to 35.

#164 to #173 come from the design review ([design-review.md](design-review.md), [DESIGN.md](../DESIGN.md)), approved by the
owner on 2026-12-23: one issue per screen, whose blockers set the order among steps 18 to 27. #179 to #181 are the widgets the owner chose on 2026-12-23, built after the main app works. The
owner asked for #173 the same day. #172, #173 and #179 to #181 are built.

#174 (pick 16, Could, labels `bug` and `web`) is the one website fix from that review: "Check my tone" wraps next to
the sent chip on a phone. It is not blocked and not part of the native app.

#47 is the backlog of everything else; an item there gets its own issue and a place in this list when it is planned.

## Dependencies at a glance

```mermaid
graph LR
  I40["#40 device safety"] --> I86["#86 device chip, sheet"]
  I84["#84 result card"] --> I86
  I84 --> I88["#88 action bar, failures"]
  I86 --> I88
  I84 --> I90["#90 home, first run"]
  I86 --> I90
  I84 --> I91["#91 header, two panes"]
  I95["#95 match score"] --> I96["#96 match meter"]
  I88 --> I96
  I84 --> I94["#94 motion"]
  I86 --> I94
  I88 --> I94
  I40 --> I18["#18 owner checks, submit"]
  I84 --> I18
  I86 --> I18
  I88 --> I18
  I18 --> I16["#16 App Store v1"]
```

## Decisions that still hold

- The redesign is part of v1 (2026-12-18).
- Design first: a change to the UI is planned and mocked up for iPhone, iPad and web before it is built, and the
  owner picks what gets built.
- In the iOS app the native connection bar and sheet stay; the page hides its own device chip and sheet there
  (2026-12-18, [ui-architecture.md](ui-architecture.md)).
- "Send the old tone back" is approved, only through the guarded send path (#88).
- #32 went first and the device drafts #64 and #67 were rebased onto it.
- Hardware tests happen after a merge, not before: a device pull request is reviewed and merged like any other
  (2026-12-19).
- The strongest model tier is for design and architecture only, including writing issues; average work and simple
  work each use the tier named in the issue (#77).

## Keeping this page right

Change the priority label, the priority line and the "blocked by" links on the issue, the table in #77 and this
page together.
