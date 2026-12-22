import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { en } from '../../src/i18n/en.ts';
import { fill, fromBrowser, setLang, t } from '../../src/i18n/index.ts';
import { nl } from '../../src/i18n/nl.ts';
import { toneEn } from '../../src/i18n/tone.en.ts';
import { toneNl } from '../../src/i18n/tone.nl.ts';
import { ARTISTS, artistNote, CATS, GTR, REC, SONGS } from '../../src/tone/data.ts';
import { suggest } from '../../src/tone/suggest.ts';

const placeholders = (s: string): string[] => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const tags = (s: string): string[] => [...s.matchAll(/<\/?([a-z]+)/g)].map((m) => m[0]);

test('catalogues: the same keys, the same placeholders and the same markup in both languages', () => {
  assert.deepEqual(Object.keys(en).sort(), Object.keys(nl).sort());
  for (const k of Object.keys(nl) as (keyof typeof nl)[]) {
    assert.deepEqual(placeholders(en[k]), placeholders(nl[k]), k);
    assert.deepEqual(tags(en[k]), tags(nl[k]), k);
    assert.ok(en[k].trim(), k);
  }
});

test('tone texts: every artist, guitar, tone type and tip in both languages', () => {
  for (const text of [toneNl, toneEn]) {
    assert.deepEqual(Object.keys(text.artists).sort(), ARTISTS.map((a) => a[3]).sort());
    assert.deepEqual(Object.keys(text.guitars).sort(), Object.keys(GTR).sort());
    assert.deepEqual(Object.keys(text.tips).sort(), Object.keys(CATS).sort());
  }
  for (const c of Object.keys(CATS) as (keyof typeof CATS)[]) assert.deepEqual(Object.keys(toneEn.tips[c]).sort(), Object.keys(toneNl.tips[c]).sort(), c);
});

test('language: texts follow the chosen language, also the tone data read through getters', () => {
  try {
    setLang('en');
    assert.equal(t('search.none', { term: 'x' }), 'Nothing found for "x". Check the spelling, or search for the artist alone.');
    assert.equal(GTR.hb_hot.name, 'Humbuckers, high output');
    assert.match(REC.clean.tips.amp, /^Look for a clean profile/);
    assert.equal(artistNote(ARTISTS[0]), 'Marshall-style rhythm');
    assert.equal(
      suggest({ song: 'x', artist: 'X', genre: 'Rock, indie rock' }).description,
      'Suggestion based on genre: rock, indie rock. Confidence: fair. This is a starting point, adjust it by ear.',
    );
    setLang('nl');
    assert.equal(GTR.hb_hot.name, 'Humbuckers, hoge output');
    assert.equal(suggest({ song: 'x', artist: 'AC/DC', genre: 'Rock' }).description, 'Artiest-voorstel (Marshall-achtig rhythm). Genre: Rock. Zekerheid: hoog.');
  } finally {
    setLang('nl');
  }
});

test('language: Dutch for a Dutch-speaking browser, English for everyone else', () => {
  assert.equal(fromBrowser(['nl-NL']), 'nl');
  assert.equal(fromBrowser(['nl-BE', 'en']), 'nl');
  assert.equal(fromBrowser(['de-DE', 'nl']), 'nl'); // the first language ToneMatch speaks
  assert.equal(fromBrowser(['en-US', 'nl']), 'en');
  assert.equal(fromBrowser(['fr-FR']), 'en');
  assert.equal(fromBrowser(['']), 'en');
  assert.equal(fromBrowser(['nlx']), 'en');
  assert.equal(fill('{a} en {b}', { a: 1 }), '1 en {b}'); // a missing value stays visible
});

// ---------- No user-visible text outside the catalogues ----------

const page = readFileSync('src/index.html', 'utf8');
const decode = (s: string): string =>
  s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
/** Texts that are the same in both languages: names, symbols, the language menu's own label. */
const NEUTRAL = new Set(['TonePair', 'MIDI', 'Audio', 'A', 'B', 'B − A', 'NRPN', 'SysEx', '–', 'Privacy', 'Kemper Profiler (USB-MIDI)', 'Line 6 AMPLIFi FX100 (Bluetooth)', 'Taal', '·', ':', 'Language', '● Live']);

test('page: the Dutch in src/index.html is the Dutch catalogue, and every text has a key', () => {
  const seen = new Set<string>();
  for (const m of page.matchAll(/<(\w+)[^>]*?\sdata-i18n(-html)?="([^"]+)"[^>]*>([\s\S]*?)<\/\1>/g)) {
    const [, , html, key, inner] = m;
    assert.ok(Object.hasOwn(nl, key), key);
    assert.equal(html ? inner : decode(inner), nl[key as keyof typeof nl], key);
    seen.add(key);
  }
  for (const m of page.matchAll(/<[^>]*\sdata-i18n-attr="([^"]+)"[^>]*>/g)) {
    for (const pair of m[1].split(';')) {
      const [attr, key] = pair.split('=');
      assert.ok(Object.hasOwn(nl, key), key);
      assert.equal(decode(m[0].match(new RegExp(`\\s${attr}="([^"]*)"`))?.[1] ?? ''), nl[key as keyof typeof nl], key);
    }
  }
  assert.ok(seen.size > 70);
  assert.equal(page.match(/<title>([^<]*)<\/title>/)?.[1], nl['page.title']);
  // what is left once the translated elements, scripts, drawings, comments and the generated texts are gone
  const rest = page
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|svg|title)\b[\s\S]*?<\/\1>/g, '')
    .replace(/<(\w+)[^>]*?\sdata-i18n(?:-html)?="[^"]+"[^>]*>[\s\S]*?<\/\1>/g, '');
  for (const m of rest.matchAll(/>([^<]+)</g)) {
    const text = decode(m[1]).trim();
    if (text) assert.ok(NEUTRAL.has(text), `text without a key in src/index.html: "${text}"`);
  }
  for (const m of rest.matchAll(/<[^>]*>/g)) {
    const covered = m[0].match(/data-i18n-attr="([^"]*)"/)?.[1].split(';').map((p) => p.split('=')[0]) ?? [];
    for (const a of m[0].matchAll(/\s(aria-label|placeholder|title|alt)="([^"]+)"/g)) {
      assert.ok(covered.includes(a[1]) || NEUTRAL.has(a[2]), `${a[1]}="${a[2]}" without a key in src/index.html`);
    }
  }
});

/** String literals of a TypeScript file: '…', "…" and the text parts of `…`, without comments and regular expressions. */
function literals(code: string): string[] {
  const out: string[] = [];
  let i = 0;
  let prev = '';
  while (i < code.length) {
    const c = code[i];
    if (code.startsWith('//', i)) i = code.indexOf('\n', i) === -1 ? code.length : code.indexOf('\n', i);
    else if (code.startsWith('/*', i)) i = code.indexOf('*/', i + 2) + 2;
    else if (c === '/' && /[(,=:[!&|?{};]|^$/.test(prev)) {
      // a regular expression: skip to its closing slash, past escapes and classes
      let cls = false;
      for (i++; i < code.length && (code[i] !== '/' || cls); i++) {
        if (code[i] === '\\') i++;
        else if (code[i] === '[') cls = true;
        else if (code[i] === ']') cls = false;
      }
      i++;
      prev = '/';
    } else if (c === "'" || c === '"' || c === '`') {
      let s = '';
      for (i++; i < code.length && code[i] !== c; i++) {
        if (code[i] === '\\') s += code[++i];
        else if (c === '`' && code.startsWith('${', i)) {
          out.push(s);
          s = '';
          const from = i + 2;
          let depth = 0;
          for (; i < code.length; i++) {
            if (code[i] === '{') depth++;
            else if (code[i] === '}' && --depth === 0) break;
          }
          out.push(...literals(code.slice(from, i)));
        } else s += code[i];
      }
      out.push(s);
      i++;
      prev = c;
    } else {
      if (!/\s/.test(c)) prev = c;
      i++;
    }
  }
  return out;
}

/** Words that only Dutch sentences use (English has none of them as a word). */
const DUTCH = /(?:^|[^a-zà-ÿ])(de|het|een|en|van|niet|je|voor|met|naar|bij|dat|deze|dit|geen|nog|wordt|kan|alleen|eerst|ook|maar|zijn|er|te|om|hier|als|wat|hoe|uit|nu|gitaar|apparaat|verbinding|nummer|opnieuw|klik|kies|zoek|speel|aan|uit|toon|waarden|stuur|sturen|verstuurd|bevestigd|niets|controleer|controleren|mislukt|gekozen|verbonden|verbind|wacht|lees|lezen|gelezen|gewijzigd|instelling|instellingen)(?=$|[^a-zà-ÿ])/i;

/** Data that only looks Dutch: genre names. */
const NOT_DUTCH = new Set(['nu metal']);

test('code: no Dutch text outside the catalogues', () => {
  const files = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts') && !/^(i18n|types)\//.test(f));
  assert.ok(files.length > 15);
  const found: string[] = [];
  for (const f of files) {
    for (const s of literals(readFileSync('src/' + f, 'utf8'))) if (DUTCH.test(s) && !NOT_DUTCH.has(s)) found.push(`${f}: ${s}`);
  }
  assert.deepEqual(found, []);
});

test('the lint above sees Dutch in strings and templates, not in comments or regular expressions', () => {
  const code = "// een opmerking\nconst a = 'Kies een getal'; const r = /niet|wel/i; const b = `x ${a ? 'ja' : \"nee\"} van y`;\n/* nog een */";
  assert.deepEqual(literals(code).filter((s) => DUTCH.test(s)), ['Kies een getal', ' van y']);
});

test("iOS app: every text of the app's own screen has its Dutch in nl.lproj, and nothing more", () => {
  const strings = readFileSync('ios/ToneMatch/Resources/nl.lproj/Localizable.strings', 'utf8');
  const table = new Map([...strings.matchAll(/^"((?:[^"\\]|\\.)*)" = "((?:[^"\\]|\\.)*)";$/gm)].map((m) => [m[1], m[2]]));
  const swift = readFileSync('ios/ToneMatch/Sources/ConnectionView.swift', 'utf8');
  // texts outside SwiftUI: String(localized: "…") in the MIDI bridge, the FX100 link and the page's panels
  const plain = ['MIDIBridge', 'AccessoryLink', 'PageView', 'Shortcuts'].map((f) => readFileSync(`ios/ToneMatch/Sources/${f}.swift`, 'utf8')).join('\n');
  // the arguments SwiftUI looks up: a literal (with \(…) as %@) in a view or modifier that takes a LocalizedStringKey
  const placed = (m: RegExpMatchArray) => m[1].replace(/\\\([^)]*\)\)?/g, '%@');
  const keys = [...swift.matchAll(/(?:Section|Picker|DisclosureGroup|LabeledContent|Toggle|Button|Text|navigationTitle|accessibilityLabel|accessibilityHint)\(\s*"((?:[^"\\]|\\.)*)"/g)].map(placed);
  keys.push(...[...plain.matchAll(/String\(localized: "((?:[^"\\]|\\.)*)"/g)].map(placed));
  // the shortcuts: titles, descriptions, the question for a parameter and the line in the Shortcuts app
  const shortcuts = readFileSync('ios/ToneMatch/Sources/Shortcuts.swift', 'utf8');
  keys.push(...[...shortcuts.matchAll(/(?:LocalizedStringResource = |IntentDescription\(\s*|title: |requestValueDialog: |shortTitle: |Summary\()"((?:[^"\\]|\\.)*)"/g)]
    .map((m) => m[1].replace(/\\\(\\\.\$(\w+)\)/g, '${$1}')));
  const said = [...shortcuts.matchAll(/phrases: \[([^\]]*)\]/g)].flatMap((m) => [...m[1].matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((p) => p[1].replace('\\(.applicationName)', '${applicationName}')));
  const spoken = [...readFileSync('ios/ToneMatch/Resources/nl.lproj/AppShortcuts.strings', 'utf8').matchAll(/^"(.*)" = "(.*)";$/gm)];
  assert.deepEqual(spoken.map((m) => m[1]).sort(), said.sort());
  for (const [, key, dutch] of spoken) assert.ok(key.includes('${applicationName}') && dutch.includes('${applicationName}'), key); // Siri needs the app's name
  assert.ok(keys.length >= 9);
  assert.deepEqual([...new Set(keys)].sort(), [...table.keys()].sort());
  for (const [k, v] of table) assert.equal(placeholders(v.replace(/%@/g, '{x}')).length, (k.match(/%@|\$\{\w+\}/g) ?? []).length, k);
});

test('tone texts: every known song has a note in both languages, and ids are unique', () => {
  const ids = SONGS.map((s) => s[4]);
  assert.equal(new Set(ids).size, ids.length);
  for (const text of [toneNl, toneEn]) assert.deepEqual(Object.keys(text.songs).sort(), ids.sort());
});

test('the texts call the product TonePair, not by its earlier name', () => {
  for (const f of ['nl', 'en', 'tone.nl', 'tone.en']) assert.doesNotMatch(readFileSync(`src/i18n/${f}.ts`, 'utf8'), /ToneMatch/, f);
});
