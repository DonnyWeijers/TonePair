# App Privacy answers (App Store Connect)

The answers to give under App Privacy in App Store Connect, kept here so they are reviewed together with code
changes. When a change adds a network host, storage outside the device or a third-party SDK, update this file and
`PRIVACY.md` in the same pull request (`test/unit/privacy.test.ts` fails when a host in `src/` is missing from
`PRIVACY.md`).

Source for the definitions below: Apple, "App privacy details on the App Store",
<https://developer.apple.com/app-store/app-privacy-details/> (read 2026-12-14).

## Privacy policy URL

`https://github.com/DonnyWeijers/TonePair/blob/main/PRIVACY.md` (English and Dutch). The app shows the same text
under "Privacy" at the bottom of the page, without a network connection (App Review Guideline 5.1.1(i),
<https://developer.apple.com/app-store/review/guidelines/>).

## Answer: "Data Not Collected"

Reasoning, per data the app sends off the device:

| Request | Data | Why it is not "collected" |
|---|---|---|
| iTunes Search API, artwork (`itunes.apple.com`, `is*.mzstatic.com`) | search text, IP address | Sent to Apple. Apple: "You are not responsible for disclosing data collected by Apple." |
| ShazamKit (Apple's framework, `SongListener.swift`) | a signature of a few seconds of sound, IP address | Sent to Apple, same as above. The sound cannot be made again from the signature (<https://developer.apple.com/documentation/shazamkit>). |
| iCloud key-value store (Apple's framework, `CloudStore.swift`, only when the player turns it on) | saved tones, setlists, names of own guitars | Stored in the player's own iCloud. The developer has no access to it, so it does not reach the developer or a partner. |
| MusicBrainz (`musicbrainz.org`) | artist name or search text, IP address | Sent to service a request in real time; nothing reaches or is kept by the developer. |
| Spotify oEmbed (`open.spotify.com`) | the pasted track link, IP address | Same. |

- Apple defines "collect" as "transmitting data off the device in a way that allows you and/or your third-party
  partners to access it for a period longer than what is necessary to service the transmitted request in real time",
  and says an IP address "sent on a server call and not retained" need not be disclosed.
- "Third-party partners" are "analytics tools, advertising networks, third-party SDKs, or other external vendors whose
  code you've added to your app". TonePair contains no third-party code that sends data; it calls public web APIs.
  In the app no code from a server runs: the app itself fetches iTunes Search and the page reads the answer as data
  (on the website the same search is loaded as a script, JSONP, because iTunes sends no CORS headers).
- No tracking, no advertising, no accounts, no analytics, nothing that reports crashes to the developer. Settings, saved tones and
  recent songs stay in `localStorage` on the device. Audio is analysed on the device and not stored or sent (song
  recognition sends Apple a signature of it, see the table); a tone
  measurement the player keeps as a reference is stored as numbers only, in the same `localStorage`. Data that never
  leaves the device is not "collected" in Apple's sense, so the answer stays "Data Not Collected".
- The song that plays in Apple Music (`MusicRow.swift`, 2.0) is read on the device after iOS asked for access to the media library. A tap
  looks it up like a search (first and third row of the table). The answer stays "Data Not Collected".
- "Report a problem" (#51) transmits nothing either. It shows a text with names replaced; the user reads it and then
  shares it with the iOS share sheet, copies it, or pastes it into a GitHub issue in Safari. MetricKit gives the app the
  crashes of earlier runs on the device; one line per crash (versions, exception and signal) goes in that text. Apple's
  definition is about "transmitting data off the device", and here the app does not do that: the user sends a message
  with another app. The answer stays "Data Not Collected". Were the app ever to send a report itself, this would change.
- The bundled fonts are inside the page (no font server).

## Open point for the owner

Apple also says: "Data collected via web traffic must be declared, unless you are enabling the user to navigate the
open web." MusicBrainz and Spotify may keep their own server logs; whether those count as the developer's
"third-party partners" is a judgement call that was not verified with Apple. If you prefer the cautious answer,
declare **Search History**, used for **App Functionality**, **not linked** to the user, **not used for tracking**.
