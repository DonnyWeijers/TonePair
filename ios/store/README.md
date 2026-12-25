# App Store listing

What goes into App Store Connect for the App Store app (scheme `TonePairWeb`, no FX100), kept here so it is reviewed
like code (#60). The app is called TonePair (chosen in #18), and so are the website and this repository.
No trademark TonePair was found on 2026-12-22 in the EU, its member states and the Benelux (TMview, EUIPO) or the US
(USPTO). The app is not released in the UK, so that register was not searched. Checked against the app with the Helix export (#75) and own amps (#72) on
2026-12-22.

| File | What |
|---|---|
| `listing.en.md`, `listing.nl.md` | name, subtitle, promotional text, description, keywords, what's new |
| `review-notes.md` | notes for App Review: how to try the app without hardware |
| `review-notes-2.0.md` | the same for the app with native screens, for when it takes over (#158) |
| `screenshots/` (not in git) | 1.x: made by `node scripts/ios-screenshots.mjs` after `npm run build`. 2.0: made on a Mac by `ios/store-shots.sh` |

Field limits: name and subtitle 30 characters, promotional text 170, description 4000, keywords 100 bytes with every
keyword longer than two characters and no names of other apps or companies (Apple's App Store Connect help,
[App information](https://developer.apple.com/help/app-store-connect/reference/app-information/app-information/) and
[Platform version information](https://developer.apple.com/help/app-store-connect/reference/app-information/platform-version-information/),
read 2026-12-22).

## Other fields

| Field | Value | Note |
|---|---|---|
| Category | Music | |
| Price | Free (the owner's decision, 2026-12-22) | keeps the MusicBrainz tag licence (CC BY-NC-SA 3.0, #26) simple |
| Availability | every country or region except the United Kingdom (the owner's decision, 2026-12-22) | Pricing and Availability > App Availability > Specific Countries or Regions. <https://developer.apple.com/help/app-store-connect/manage-your-apps-availability/manage-availability-for-your-app-on-the-app-store/> |
| Privacy policy URL | `https://github.com/DonnyWeijers/TonePair/blob/main/PRIVACY.md` | |
| App Privacy | see `../APP-PRIVACY.md` | |
| Support URL | `https://github.com/DonnyWeijers/TonePair/blob/main/SUPPORT.md` | has the contact address, the only place in this repository that does. Apple wants "actual contact information" on this page, "as may be required by local law" |
| Age rating | the lowest rating (4+) | no violence, mature themes, gambling, web browsing or user-generated content; song and artist names come from search results. The questionnaire was renewed in 2025/2026 (<https://developer.apple.com/news/upcoming-requirements/>): answer it in App Store Connect |
| Export compliance | answered by `ITSAppUsesNonExemptEncryption = NO` in Info.plist | |
| EU trader status (DSA) | Non-trader (the owner's decision, 2026-12-22) | a non-trader (not acting in a trade or business) declares that in App Store Connect; a trader's address, phone and email would be shown on the product page. Look at it again if the app ever earns money. <https://developer.apple.com/help/app-store-connect/manage-compliance-information/manage-european-union-digital-services-act-trader-requirements/> |

## Song covers and Apple's badge

Checked on 2026-12-25 against the terms of the [Search API](https://developer.apple.com/library/archive/documentation/AudioVideo/Conceptual/iTuneSearchAPI/index.html)
and the [Apple Music guidelines](https://marketing.services.apple/apple-music-identity-guidelines). A cover may only be shown to
promote that song, close to a badge approved by Apple that links to it. So a cover stands only on the tone and on the song that was heard,
each with the unchanged "Listen on Apple Music" badge (`src/badges/README.md`). Lists, widgets and the Watch show none. The terms name
the older "Download on iTunes" badge; Apple's guidelines now give the Apple Music badge for songs.

## Before submitting

- The listing names the Helix / HX preset file. Import one in HX Edit first (checklist in `docs/helix-export.md`), and try
  "Download preset" on an iPhone. If either fails, take Helix out of the app and out of the listing.

## Screenshots of 2.0

`ios/store-shots.sh <TonePair.app> <folder>` takes six pictures per size and language from a debug build on simulators of its own: the
suggested tone, a tone that was sent and read back, search, "Check my tone", a setlist that plays, and "My tones". iPhone 6.9"
(1320 x 2868) and iPad 13" (2064 x 2752), dark, English and Dutch. App Store Connect scales these down for smaller devices. The app runs
with `-store YES`: the demo Stage, and songs and artists that do not exist in place of the search (`StoreShots` in
`ios/TonePair/Sources/Shots.swift`), so there is no artwork, no Apple badge and no real artist in the pictures.

On the owner's MacBook, for an open pull request (without `pr`: main):

```sh
gh workflow run tonepair-mac.yml -R DonnyWeijers/homelab -f pr=<number> -f native=true -f old=false -f only=store -f patience=50
```

The pictures are in the log of that run; `tonepair-mac.yml` has the command that unpacks them. They end in `.jpeg` because that
workflow makes `.jpg` and `.png` smaller.

The app leaves the name Kemper out of these pictures (`StoreShots.unbranded`), because of guideline 2.3.7 (see below). The amp in them is
the demo, so its rig is called "Demo Crunch". The date in the iPad's status bar stays English in the Dutch pictures: the
simulator does not translate it (2026-12-24).

## Screenshots of 1.x

`node scripts/ios-screenshots.mjs` (`nl` for Dutch) takes three per size from the built page in WebKit, with the demo
Stage and a made-up song without artwork: search, the suggested tone, and a tone that was sent and read back. The app's
own bar above the page is not in them; for pictures with the bar, take them on a device or in the simulator. iPhone 6.9" (1320 x 2868) and iPad 13" (2064 x 2752). They still
show the device name "Kemper Profiler Stage" and Apple's badge and the text link "MusicBrainz": check
before uploading whether you want those visible (guideline 2.3.7 on third-party marks in metadata,
<https://developer.apple.com/app-store/review/guidelines/>).
