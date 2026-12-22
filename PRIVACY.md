# Privacy policy / Privacyverklaring

ToneMatch (the web page and the iPhone/iPad app). Last changed: 2026-12-22.
Nederlands: zie hieronder.

## English

Short version: ToneMatch has no accounts, no analytics, no advertising and no server of its own. Nothing you do in
ToneMatch is sent to the makers of ToneMatch.

What stays on your device
- Your settings, saved tones, setlists, your guitars and recently picked songs are stored in the browser's or the app's local
  storage (`localStorage`). They never leave the device by themselves. "Export" in "My tones" makes a file with your
  tones, setlists, their songs and your guitars' names; you decide where it goes. "Import" reads a file on the device.
  "Geschiedenis wissen" removes the recent songs; clearing
  the site data (or deleting the app) removes everything.
- The audio input (the amplifier's USB audio or a microphone, only when you start the tone analysis yourself) is
  analysed on the device. The sound is not recorded, stored or sent anywhere. When you keep a tone measurement as a
  reference ("Bewaar deze toon" after "Meet toon"), only its numbers (the share of low, mid and high, brightness,
  peaks, decay and noise) are stored in local storage, with what they belong to: the artist, optionally the song, the
  guitar, the amplifier and its rig, the tone type, whether the sound came in over USB or a microphone, and the date.
- The connection to your amplifier (Kemper over MIDI, Line 6 AMPLIFi FX100 over Bluetooth) is local between your
  device and the amplifier.

What is sent to other services, and when
ToneMatch asks these services for song information only when you do something that needs it, and for the covers of
your recent songs. Like every internet request, each one also shows your IP address to that service. ToneMatch sends no name, account, device identifier or
cookie of its own.

| Service | When | What ToneMatch sends |
|---|---|---|
| Apple iTunes Search API (`itunes.apple.com`) | every song search | your search text |
| Apple artwork servers (`is1.mzstatic.com` and similar) | when a song you pick has a cover, and for your recent songs when the start screen opens | nothing beyond the request for that image |
| MusicBrainz (`musicbrainz.org`) | when you pick a song, and when iTunes finds nothing or cannot be reached | the artist name, or your search text |
| Spotify oEmbed (`open.spotify.com`) | only when you paste a Spotify link | that link |

Links you choose to open (the store link next to a cover, the version number in the footer) open the other site
like any link; that site's own privacy policy then applies.

What these services do with a request is described in their own policies:
- Apple: https://www.apple.com/legal/privacy/
- MusicBrainz (MetaBrainz Foundation): https://metabrainz.org/privacy
- Spotify: https://www.spotify.com/legal/privacy-policy/

Why
The requests are made only to carry out what you asked for: finding the song and its genre so that ToneMatch can
suggest a tone. The makers of ToneMatch do not receive, store or see this data.

Questions
Open an issue in the ToneMatch repository: https://github.com/DonnyWeijers/tonematch/issues

Changes
Changes to this policy are made in the same repository, so every version and its date can be seen there.

## Nederlands

Kort: ToneMatch heeft geen accounts, geen statistieken, geen advertenties en geen eigen server. Niets wat je in
ToneMatch doet gaat naar de makers van ToneMatch.

Wat op je apparaat blijft
- Je instellingen, bewaarde tonen, je gitaren en recent gekozen nummers staan in de lokale opslag van de browser of
  de app (`localStorage`). Ze verlaten het apparaat niet vanzelf. "Exporteer" bij "Mijn tonen" maakt een bestand met je
  tonen, hun nummers en de namen van je gitaren; jij bepaalt waar het heen gaat. "Importeer" leest een bestand op het
  apparaat. "Geschiedenis wissen" haalt de recente nummers weg; de
  sitegegevens wissen (of de app verwijderen) haalt alles weg.
- De audio-ingang (de USB-audio van de versterker of een microfoon, alleen als je zelf de toonanalyse start) wordt
  op het apparaat geanalyseerd. Het geluid wordt niet opgenomen, bewaard of verstuurd. Bewaar je een toonmeting als
  referentie ("Bewaar deze toon" na "Meet toon"), dan komen alleen de meetwaarden (het aandeel laag, mid en hoog,
  helderheid, pieken, uitklinken en ruis) in de lokale opslag, met waar ze bij horen: de artiest, eventueel het nummer,
  de gitaar, de versterker en zijn rig, het toontype, of het geluid via USB of een microfoon binnenkwam, en de datum.
- De verbinding met je versterker (Kemper via MIDI, Line 6 AMPLIFi FX100 via Bluetooth) loopt alleen tussen je
  apparaat en de versterker.

Wat naar andere diensten gaat, en wanneer
ToneMatch vraagt deze diensten alleen om informatie over een nummer als je iets doet waarvoor dat nodig is, en om
de hoesjes van je recente nummers. Zoals bij elk verzoek via internet ziet die dienst daarbij ook je IP-adres. ToneMatch stuurt geen naam, account,
apparaat-ID of eigen cookie mee.

| Dienst | Wanneer | Wat ToneMatch stuurt |
|---|---|---|
| Apple iTunes Search API (`itunes.apple.com`) | bij elke zoekopdracht | je zoektekst |
| Apple-servers voor hoesjes (`is1.mzstatic.com` en vergelijkbaar) | als een nummer dat je kiest een hoesje heeft, en voor je recente nummers als het beginscherm opent | niets behalve het verzoek om die afbeelding |
| MusicBrainz (`musicbrainz.org`) | als je een nummer kiest, en als iTunes niets vindt of niet bereikbaar is | de naam van de artiest, of je zoektekst |
| Spotify oEmbed (`open.spotify.com`) | alleen als je een Spotify-link plakt | die link |

Links die je zelf opent (de winkellink naast een hoesje, het versienummer onderaan) openen de andere site zoals elke
link; dan geldt de privacyverklaring van die site.

Wat deze diensten met een verzoek doen, staat in hun eigen privacyverklaring:
- Apple: https://www.apple.com/legal/privacy/
- MusicBrainz (MetaBrainz Foundation): https://metabrainz.org/privacy
- Spotify: https://www.spotify.com/legal/privacy-policy/

Waarom
De verzoeken worden alleen gedaan om uit te voeren waar je om vraagt: het nummer en het genre vinden, zodat
ToneMatch een toon kan voorstellen. De makers van ToneMatch ontvangen, bewaren of zien deze gegevens niet.

Vragen
Open een issue in de ToneMatch-repository: https://github.com/DonnyWeijers/tonematch/issues

Wijzigingen
Deze verklaring wordt in dezelfde repository aangepast, zodat elke versie met datum daar te zien is.
