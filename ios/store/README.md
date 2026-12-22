# App Store listing

What goes into App Store Connect for the App Store app (scheme `ToneMatch`, no FX100), kept here so it is reviewed
like code (#60). The texts are drafts: the app name is still open (#18), so "ToneMatch" stands in for it.

| File | What |
|---|---|
| `listing.en.md`, `listing.nl.md` | name, subtitle, promotional text, description, keywords, what's new |
| `review-notes.md` | notes for App Review: how to try the app without hardware |
| `screenshots/` (not in git) | made by `node scripts/ios-screenshots.mjs` after `npm run build` |

Field limits used below, as App Store Connect shows them: name and subtitle 30 characters, promotional text 170,
keywords 100, description 4000 (from Apple's App Store Connect help, "Platform version information" and "App
information"; not re-checked for this draft).

## Other fields

| Field | Proposal | Note |
|---|---|---|
| Category | Music | |
| Price | Free | keeps the MusicBrainz tag licence (CC BY-NC-SA 3.0, #26) simple |
| Privacy policy URL | `https://github.com/DonnyWeijers/tonematch/blob/main/PRIVACY.md` | |
| App Privacy | see `../APP-PRIVACY.md` | |
| Support URL | `https://github.com/DonnyWeijers/tonematch/issues` | no other contact details in this repository |
| Age rating | the lowest rating (4+) | no violence, mature themes, gambling, web browsing or user-generated content; song and artist names come from search results. The questionnaire was renewed in 2025/2026 (<https://developer.apple.com/news/upcoming-requirements/>): answer it in App Store Connect |
| Export compliance | answered by `ITSAppUsesNonExemptEncryption = NO` in Info.plist | |
| EU trader status (DSA) | **the owner's decision** | a trader's address, phone and email are shown on the product page; a non-trader (not acting in a trade or business) declares that instead. Free hobby app points to non-trader. <https://developer.apple.com/help/app-store-connect/manage-compliance-information/manage-european-union-digital-services-act-trader-requirements/> |

## Screenshots

`node scripts/ios-screenshots.mjs` (`nl` for Dutch) takes three per size from the built page in WebKit, with the demo
Stage and a made-up song without artwork: search, the suggested tone, and a tone that was sent and read back. The app's
own bar above the page is not in them; for pictures with the bar, take them on a device or in the simulator. iPhone 6.9" (1320 x 2868) and iPad 13" (2064 x 2752). They still
show the device name "Kemper Profiler Stage" and the text links "View in Apple Music" and "MusicBrainz": check
before uploading whether you want those visible (guideline 2.3.7 on third-party marks in metadata,
<https://developer.apple.com/app-store/review/guidelines/>).
