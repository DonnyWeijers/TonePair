# Notes for App Review

TonePair suggests a guitar tone for a song and can send it to a Kemper Profiler Stage (a guitar amplifier) over a
USB cable, as a class-compliant USB MIDI device. No account and no login.

How to try it without the hardware:
1. The first start asks which device and guitar you have; "Skip" is fine.
2. Tap the bar above the page (device and status) to open the connection screen, choose "Kemper Profiler Stage
   (USB-MIDI)" and turn on "Demo: a simulated Stage". The app then talks to a simulated amplifier inside the app.
   Nothing is sent outside the app.
3. In the same screen, pick "Current rig on the Stage" under "Rig to edit" and tap "Done".
4. Search any song ("Find tone") and pick one of the results: the suggested tone appears with its knobs.
5. "Send to rig" sends the tone and reads it back ("Sent · 40 of 40 verified"). "Adjust live" sends each knob change.
6. "Check my tone", and "Open tone analysis" followed by "Listen", ask for the microphone; the sound is analysed on the
   device and not stored or sent. If access is refused, the app says so and offers "Open Settings" and "Skip the check".
   "More settings" in the connection screen has the rig scan and the diagnosis.
7. "Hear which song is playing", under the search field (iOS 17 and newer), asks for the microphone and recognizes music
   playing nearby with ShazamKit. "Get this tone" then shows the tone for that song. It listens for at most 20 seconds and
   only after a tap.

Other choices in the connection screen, none of which connects to anything in this app:
- "No device (set it by hand)": the values for any amp. "My amps" describes your own amp's knobs and scale.
- "Line 6 Helix / HX (preset file)": "Download preset" makes a preset file on the device and opens the share sheet. The
  user imports it with Line 6's HX Edit on a computer.
- "Line 6 AMPLIFi FX100": this app cannot connect to it and says so; it offers the values to set by hand.

"Report a problem" (at the bottom of the page) shows a text about the app and the connection. The app sends it nowhere: the
user shares it with the share sheet, copies it, or opens an empty GitHub issue in Safari.

The support page is the source code repository, which still has the earlier project name, tonematch.

The interface is in English and Dutch (it follows the device language). Network use: Apple's iTunes Search API for song search and artwork, Apple's ShazamKit for song recognition, MusicBrainz for
genre tags, and Spotify's oEmbed endpoint only when a Spotify link is pasted. The privacy policy is in the app at
the bottom of the page ("Privacy").

Hardware connection: USB device class MIDI, which needs no MFi accessory protocol; the app declares none.
