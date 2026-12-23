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
| `screenshots/` (not in git) | made by `node scripts/ios-screenshots.mjs` after `npm run build` |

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

## Before submitting

- The listing names the Helix / HX preset file. Import one in HX Edit first (checklist in `docs/helix-export.md`), and try
  "Download preset" on an iPhone. If either fails, take Helix out of the app and out of the listing.

## Screenshots

`node scripts/ios-screenshots.mjs` (`nl` for Dutch) takes three per size from the built page in WebKit, with the demo
Stage and a made-up song without artwork: search, the suggested tone, and a tone that was sent and read back. The app's
own bar above the page is not in them; for pictures with the bar, take them on a device or in the simulator. iPhone 6.9" (1320 x 2868) and iPad 13" (2064 x 2752). They still
show the device name "Kemper Profiler Stage" and Apple's badge and the text link "MusicBrainz": check
before uploading whether you want those visible (guideline 2.3.7 on third-party marks in metadata,
<https://developer.apple.com/app-store/review/guidelines/>).
