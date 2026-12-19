# Notes for App Review

ToneMatch suggests a guitar tone for a song and can send it to a Kemper Profiler Stage (a guitar amplifier) over a
USB cable, as a class-compliant USB MIDI device. No account and no login.

How to try it without the hardware:
1. Search any song in the field at the top ("Zoek toon") and pick one of the results: the suggested tone appears
   with its knobs.
2. Tap the bar above the page (device and status) to open the connection screen, choose "Kemper Profiler Stage
   (USB-MIDI)" and turn on "Demo: een gesimuleerde Stage" (the same switch is in the page's "Verbinding" panel).
   The app then talks to a simulated amplifier inside the app: "Diagnose", "Scan rigs", "Stuur naar rig" and
   "Live bijsturen" work as with the real device. Nothing is sent outside the app.
3. "Toonanalyse" asks for the microphone; the sound is analysed on the device and not stored or sent.

The interface is in English and Dutch (it follows the device language). Network use: Apple's iTunes Search API for song search and artwork, MusicBrainz for
genre tags, and Spotify's oEmbed endpoint only when a Spotify link is pasted. The privacy policy is in the app at
the bottom of the page ("Privacy").

Hardware connection: USB device class MIDI, which needs no MFi accessory protocol; the app declares none.
