# Notice

ToneMatch's Line 6 AMPLIFi code (the "Line 6 AMPLIFi FX100: protocol" section of `ToneMatch-v13.html`) is a
JavaScript port of the AMPLIFi protocol code in Amplifree:

> Amplifree
> Copyright 2026 Amplifree contributors
>
> Licensed under the Apache License, Version 2.0 (see `LICENSES/Apache-2.0.txt`).

Source: <https://github.com/zz9pa/Amplifree>. Changes: ported from Kotlin to JavaScript (Web Serial instead of
Android Bluetooth) and reduced to connecting, reading the live tone and setting live parameters. Preset saves and
loads, model changes, the tuner and preset scanning were left out.

AMPLIFi, Line 6, Yamaha, Kemper and Spotify are trademarks of their respective owners. ToneMatch is not affiliated
with, endorsed by or sponsored by them; the names only identify the hardware and services it works with.
