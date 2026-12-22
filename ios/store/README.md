# App Store listing

What goes into App Store Connect for the App Store app (scheme `ToneMatch`, no FX100), kept here so it is reviewed
like code (#60). The app is called TonePair (chosen in #18), and so
is the website; this repository stays tonematch. Before submitting, search TonePair in TMview and at the USPTO (classes 9 and 42). Checked against the app with the
Helix export (#75) and own amps (#72) on 2026-12-22.

| File | What |
|---|---|
| `listing.en.md`, `listing.nl.md` | name, subtitle, promotional text, description, keywords, what's new |
| `review-notes.md` | notes for App Review: how to try the app without hardware |
| `screenshots/` (not in git) | made by `node scripts/ios-screenshots.mjs` after `npm run build` |

Field limits: name and subtitle 30 characters, promotional text 170, description 4000, keywords 100 bytes with every
keyword longer than two characters and no names of other apps or companies (Apple's App Store Connect help,
[App information](https://developer.apple.com/help/app-store-connect/reference/app-information/app-information/) and
[Platform version information](https://developer.apple.com/help/app-store-connect/reference/app-information/platform-version-information/),
read 2026-12-22).

## Other fields

| Field | Proposal | Note |
|---|---|---|
| Category | Music | |
| Price | Free | keeps the MusicBrainz tag licence (CC BY-NC-SA 3.0, #26) simple |
| Privacy policy URL | `https://github.com/DonnyWeijers/tonematch/blob/main/PRIVACY.md` | |
| App Privacy | see `../APP-PRIVACY.md` | |
| Support URL | `https://github.com/DonnyWeijers/tonematch/issues` | **open, the owner's decision**: Apple says this page "must lead to actual contact information (legal address, email address, telephone number), as may be required by local law", and the issues page has none |
| Age rating | the lowest rating (4+) | no violence, mature themes, gambling, web browsing or user-generated content; song and artist names come from search results. The questionnaire was renewed in 2025/2026 (<https://developer.apple.com/news/upcoming-requirements/>): answer it in App Store Connect |
| Export compliance | answered by `ITSAppUsesNonExemptEncryption = NO` in Info.plist | |
| EU trader status (DSA) | **the owner's decision** | a trader's address, phone and email are shown on the product page; a non-trader (not acting in a trade or business) declares that instead. Free hobby app points to non-trader. <https://developer.apple.com/help/app-store-connect/manage-compliance-information/manage-european-union-digital-services-act-trader-requirements/> |

## Before submitting

- The listing names the Helix / HX preset file. Import one in HX Edit first (checklist in `docs/helix-export.md`), and try
  "Download preset" on an iPhone. If either fails, take Helix out of the app and out of the listing.
- Apple's terms for iTunes Search artwork ask for a store badge next to a cover
  (<https://performance-partners.apple.com/search-api>). The app has a text link; #18 has the decision.

## Screenshots

`node scripts/ios-screenshots.mjs` (`nl` for Dutch) takes three per size from the built page in WebKit, with the demo
Stage and a made-up song without artwork: search, the suggested tone, and a tone that was sent and read back. The app's
own bar above the page is not in them; for pictures with the bar, take them on a device or in the simulator. iPhone 6.9" (1320 x 2868) and iPad 13" (2064 x 2752). They still
show the device name "Kemper Profiler Stage" and the text links "View in Apple Music" and "MusicBrainz": check
before uploading whether you want those visible (guideline 2.3.7 on third-party marks in metadata,
<https://developer.apple.com/app-store/review/guidelines/>).
