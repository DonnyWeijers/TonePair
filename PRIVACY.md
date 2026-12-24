# Privacy policy / Privacyverklaring

TonePair (the web page and the iPhone/iPad app). Last changed: 2026-12-24.
Nederlands: zie hieronder.

## English

Short version: TonePair has no accounts, no analytics, no advertising and no server of its own. Nothing you do in
TonePair is sent to the makers of TonePair, unless you send them a problem report yourself.

What stays on your device
- Your settings, saved tones, setlists, your guitars and amps, and recently picked songs are stored in the browser's or
  the app's local storage (`localStorage`). They never leave the device by themselves, unless you turn on iCloud (see below). "Export" in "My tones" makes a
  file with your tones, setlists, their songs and your guitars' names; you decide where it goes. "Import" reads a file
  on the device. "Clear history" removes the recent songs; clearing
  the site data (or deleting the app) removes everything.
- "Keep in sync with iCloud" in the iPhone and iPad app is off until you turn it on. Then your saved tones, setlists with their songs, and your
  guitars' names are also in the iCloud storage of your own Apple account, and Apple passes them to your other devices with TonePair. The makers
  of TonePair cannot see them. What you delete while it is on is deleted there too. Turning it off leaves the tones on the device and in iCloud.
- With an Apple Watch, the iPhone app sends the names in the setlist that plays to TonePair on your Watch, directly. The Watch stores nothing.
- In the iPhone and iPad app, the widgets and the Live Activity show the names of your setlists and songs and the knobs of your last tone. The
  app keeps these in a folder on the device that only TonePair and its widgets can read. What you put on the Lock Screen can be seen by
  others who see your screen.
- The audio input (the amplifier's USB audio or a microphone, only when you start the tone analysis yourself) is
  analysed on the device. The sound is not recorded, stored or sent anywhere. When you keep a tone measurement as a
  reference ("Save this tone" after "Measure tone"), only its numbers (the share of low, mid and high, brightness,
  peaks, decay and noise) are stored in local storage, with what they belong to: the artist, optionally the song, the
  guitar, the amplifier and its rig, the tone type, whether the sound came in over USB or a microphone, and the date.
- In the iPhone and iPad app, "Hear which song is playing" listens through the microphone for at most 20 seconds after
  you tap it. Apple's ShazamKit makes a signature (a digital fingerprint) of the sound on the device and sends that to
  Apple to find the song. The sound itself is not stored or sent, and cannot be made again from the signature.
- In the iPhone and iPad app, "Song from Apple Music" reads the title and artist of the song that plays in the Apple Music app, after iOS asked
  for your permission. It reads nothing else of your music library and changes nothing in it. The name goes to other services only when you tap the song, as with a search.
- The connection to your amplifier (Kemper or other gear over MIDI, Line 6 AMPLIFi FX100 over Bluetooth) is local between your
  device and the amplifier.
- A preset file for Line 6 Helix / HX is made on your device. It goes only where you save or share it.
- "Share with a link" makes a link and a QR code on your device. The tone is in the part of the link after the `#`, which
  a browser does not send to the website. In the app the link starts with `tonepair.don.sh`, the TonePair website; whoever
  opens it loads that page. The link holds the song, the artist, the values and the name you gave the tone.
- "Report a problem" makes a text on your device: the version, your browser or device type and system version, the
  amplifier you chose, your guitar's pickup type, how the last send ended, the last errors and the log of the
  connection (in the app also crashes of earlier runs, which iOS reports to the app). Names of rigs, ports, tones and
  guitars are replaced, and the songs you looked up are only in it when you tick that. What you type under "What
  happened?" goes in as you write it. You see the whole text first. TonePair does not send it: you share, copy or
  download it, or paste it into a GitHub issue, which is public. The errors and the log are gone when you close the page.

What is sent to other services, and when
TonePair asks these services for song information only when you do something that needs it. Like every internet request, each one also shows your IP address to that service. TonePair sends no name, account, device identifier or
cookie of its own.

| Service | When | What TonePair sends |
|---|---|---|
| Apple iTunes Search API (`itunes.apple.com`) | every song search, when the app heard a song, and when you tap the song from Apple Music | your search text, or the title and artist of that song |
| Apple artwork servers (`is1.mzstatic.com` and similar) | when a song you pick has a cover | nothing beyond the request for that image |
| Apple ShazamKit (iPhone and iPad app only) | when you tap "Hear which song is playing" | a signature of the sound, not the sound itself |
| MusicBrainz (`musicbrainz.org`) | when you pick a song, and when iTunes finds nothing or cannot be reached | the artist name, or your search text |
| Spotify oEmbed (`open.spotify.com`) | only when you paste a Spotify link | that link |

Links you choose to open (the store link next to a cover, the version number in the footer) open the other site
like any link; that site's own privacy policy then applies.

What these services do with a request is described in their own policies:
- Apple: https://www.apple.com/legal/privacy/
- MusicBrainz (MetaBrainz Foundation): https://metabrainz.org/privacy
- Spotify: https://www.spotify.com/legal/privacy-policy/

Why
The requests are made only to carry out what you asked for: finding the song and its genre so that TonePair can
suggest a tone. The makers of TonePair do not receive, store or see this data. They only see a problem
report that you send them, and use it to find and fix the problem.

Questions
Open an issue in the TonePair repository: https://github.com/DonnyWeijers/TonePair/issues

Changes
Changes to this policy are made in the same repository, so every version and its date can be seen there.

## Nederlands

Kort: TonePair heeft geen accounts, geen statistieken, geen advertenties en geen eigen server. Niets wat je in
TonePair doet gaat naar de makers van TonePair, tenzij je ze zelf een verslag van een probleem stuurt.

Wat op je apparaat blijft
- Je instellingen, bewaarde tonen, setlists, je gitaren en versterkers en recent gekozen nummers staan in de lokale
  opslag van de browser of de app (`localStorage`). Ze verlaten het apparaat niet vanzelf, tenzij je iCloud aanzet (zie hieronder). "Exporteer" bij "Mijn tonen" maakt een bestand met je
  tonen, setlists, hun nummers en de namen van je gitaren; jij bepaalt waar het heen gaat. "Importeer" leest een bestand op het
  apparaat. "Geschiedenis wissen" haalt de recente nummers weg; de
  sitegegevens wissen (of de app verwijderen) haalt alles weg.
- "Houd gelijk met iCloud" in de app voor iPhone en iPad staat uit tot je het aanzet. Dan staan je bewaarde tonen, setlists met hun nummers en
  de namen van je gitaren ook in de iCloud-opslag van je eigen Apple-account, en geeft Apple ze door aan je andere apparaten met TonePair. De
  makers van TonePair kunnen ze niet zien. Wat je verwijdert terwijl het aanstaat, verdwijnt daar ook. Zet je het uit, dan blijven de tonen op
  het apparaat en in iCloud staan.
- Met een Apple Watch stuurt de iPhone-app de namen in de setlist die speelt naar TonePair op je Watch, rechtstreeks. De Watch bewaart niets.
- In de app voor iPhone en iPad tonen de widgets en de live-activiteit de namen van je setlists en nummers en de knoppen van je laatste
  toon. De app bewaart die in een map op het apparaat die alleen TonePair en zijn widgets kunnen lezen. Wat op je toegangsscherm staat,
  kan iedereen zien die je scherm ziet.
- De audio-ingang (de USB-audio van de versterker of een microfoon, alleen als je zelf de toonanalyse start) wordt
  op het apparaat geanalyseerd. Het geluid wordt niet opgenomen, bewaard of verstuurd. Bewaar je een toonmeting als
  referentie ("Bewaar deze toon" na "Meet toon"), dan komen alleen de meetwaarden (het aandeel laag, mid en hoog,
  helderheid, pieken, uitklinken en ruis) in de lokale opslag, met waar ze bij horen: de artiest, eventueel het nummer,
  de gitaar, de versterker en zijn rig, het toontype, of het geluid via USB of een microfoon binnenkwam, en de datum.
- In de app voor iPhone en iPad luistert "Hoor welk nummer speelt" hoogstens 20 seconden via de microfoon nadat je erop
  tikt. ShazamKit van Apple maakt op het apparaat een signatuur (een digitale vingerafdruk) van het geluid en stuurt die
  naar Apple om het nummer te vinden. Het geluid zelf wordt niet bewaard of verstuurd, en is niet uit de signatuur terug te halen.
- In de app voor iPhone en iPad leest "Nummer uit Apple Music" de titel en artiest van het nummer dat in de Apple Music-app speelt, nadat iOS je
  om toestemming vroeg. Het leest verder niets uit je muziekbibliotheek en verandert er niets in. De naam gaat alleen naar andere diensten als je op het nummer tikt, net als bij zoeken.
- De verbinding met je versterker (Kemper of andere apparatuur via MIDI, Line 6 AMPLIFi FX100 via Bluetooth) loopt alleen tussen je
  apparaat en de versterker.
- Een presetbestand voor Line 6 Helix / HX wordt op je apparaat gemaakt. Het gaat alleen naar waar je het bewaart of deelt.
- "Deel met een link" maakt een link en een QR-code op je apparaat. De toon zit in het deel van de link na de `#`, dat een
  browser niet naar de website stuurt. In de app begint de link met `tonepair.don.sh`, de website van TonePair; wie hem
  opent, laadt die pagina. In de link staan het nummer, de artiest, de waarden en de naam die je de toon gaf.
- "Meld een probleem" maakt een tekst op je apparaat: de versie, je browser of soort apparaat en systeemversie, de
  gekozen versterker, het type elementen van je gitaar, hoe de laatste keer sturen afliep, de laatste fouten en het log
  van de verbinding (in de app ook crashes van eerdere keren, die iOS aan de app meldt). Namen van rigs, poorten, tonen
  en gitaren zijn vervangen, en de nummers die je opzocht staan er alleen in als je dat aanvinkt. Wat je zelf invult bij
  "Wat ging er mis?" staat erin zoals je het schrijft. Je ziet eerst de hele tekst. TonePair verstuurt hem niet: je
  deelt, kopieert of downloadt hem zelf, of plakt hem in een GitHub-issue, en dat is openbaar. De fouten en het log zijn
  weg als je de pagina sluit.

Wat naar andere diensten gaat, en wanneer
TonePair vraagt deze diensten alleen om informatie over een nummer als je iets doet waarvoor dat nodig is. Zoals bij elk verzoek via internet ziet die dienst daarbij ook je IP-adres. TonePair stuurt geen naam, account,
apparaat-ID of eigen cookie mee.

| Dienst | Wanneer | Wat TonePair stuurt |
|---|---|---|
| Apple iTunes Search API (`itunes.apple.com`) | bij elke zoekopdracht, als de app een nummer heeft gehoord, en als je op het nummer uit Apple Music tikt | je zoektekst, of de titel en artiest van dat nummer |
| Apple-servers voor hoesjes (`is1.mzstatic.com` en vergelijkbaar) | als een nummer dat je kiest een hoesje heeft | niets behalve het verzoek om die afbeelding |
| Apple ShazamKit (alleen de app voor iPhone en iPad) | als je op "Hoor welk nummer speelt" tikt | een signatuur van het geluid, niet het geluid zelf |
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
TonePair een toon kan voorstellen. De makers van TonePair ontvangen, bewaren of zien deze gegevens niet. Ze zien
alleen een verslag van een probleem dat je ze zelf stuurt, en gebruiken het om het probleem te vinden en op te lossen.

Vragen
Open een issue in de TonePair-repository: https://github.com/DonnyWeijers/TonePair/issues

Wijzigingen
Deze verklaring wordt in dezelfde repository aangepast, zodat elke versie met datum daar te zien is.
