# Notes for App Review: 2.0, the app with native screens

These take the place of `review-notes.md` when 2.0 becomes the App Store app (#158).

TonePair suggests a guitar tone for a song and can send it to a Kemper Profiler Stage (a guitar amplifier) over a
USB cable, as a class-compliant USB MIDI device. No account and no login.

How to try it without the hardware:
1. The first start asks which device and guitar you have. "Skip" is fine.
2. Tap the device at the top right to open "Your device". Choose the Kemper and tap "Try the demo, without an amp". The
   app then talks to a simulated amplifier inside the app. Nothing is sent outside the app.
3. In the same screen, tap a rig under "Rig to edit", then "Done".
4. In "Find", type any song and tap one of the results: the suggested tone appears with its knobs.
5. The orange button at the bottom sends the tone and reads it back. Tap the line above the button to see the check per
   setting. "Adjust live" sends each knob change.
6. "Check my tone" asks for the microphone. The sound is analysed on the device and not stored or sent. If access is refused,
   the app says so and offers "Open Settings".
7. "Hear which song is playing", in "Find", asks for the microphone and recognizes music playing nearby with ShazamKit. It
   listens for at most 20 seconds and only after a tap.
8. "Setlists" puts songs in order. "Start" plays one: the arrow and page keys of a keyboard or pedal go to the next song.

Other choices under "Device", none of which connects to anything in this app:
- By hand: the values for any amp. "My amps" describes your own amp's knobs and scale.
- Line 6 Helix / HX: makes a preset file on the device and opens the share sheet. The user imports it with Line 6's HX Edit
  on a computer.
- Line 6 AMPLIFi FX100: this app cannot connect to it and says so. It offers the values to set by hand.

"Other gear (MIDI)" sends control changes to a MIDI device, with the numbers the user fills in.

"Report a problem" (More, and at the bottom of "Your device") shows a text about the app and the connection. The app sends it nowhere:
the user shares it with the share sheet or copies it. The support page is the source code repository.

The app works in English and Dutch and follows the device language. Network use: Apple's iTunes Search API for song search and
artwork, ShazamKit for song recognition, MusicBrainz for genre tags, and Spotify's oEmbed endpoint only when a Spotify link is
pasted. The privacy policy is in the app under More, "Privacy".

A tone saved in an earlier version is read once from that version's web storage, through a hidden web view that loads one file
of the app and nothing from the internet. All other screens are native.

Hardware connection: USB device class MIDI, which needs no MFi accessory protocol. The app declares none.
