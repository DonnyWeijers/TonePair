import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { qr } from '../../src/lib/qr.ts';
import type { LibraryTone } from '../../src/tone/library.ts';
import { KNOB_KEYS } from '../../src/tone/suggest.ts';
import { planImport } from '../../src/tone/tone-file.ts';
import { codeIn, LINK_KNOBS, readCode, toneCode, toneLink } from '../../src/tone/tone-link.ts';

const own = [{ id: 'g1', base: 'sc', name: 'My red one', trim: 1 }] as Parameters<typeof toneCode>[1];
const tone = (o: Partial<LibraryTone> = {}): LibraryTone => ({
  id: 't1', name: '', scope: 'song', artist: 'Mot\u00f6rhead & "Friends" ~ 100%', song: 'Ace (of) Spades!', guitar: 'g1', device: 'kemper',
  category: 'crunch', params: Object.fromEntries([...KNOB_KEYS].map((k, i) => [k, ((i * 7) % 101) / 10])), types: { drive: 33, mod: 0 }, at: 1, ...o,
});
const read = (code: string, mine?: (typeof own)[number]) => {
  const r = readCode(code, mine);
  assert.ok(typeof r === 'object', String(r));
  const p = planImport(r.text, [], own);
  assert.ok(typeof p === 'object', String(p));
  assert.deepEqual(p.out, []);
  return p.fresh[0];
};

test('tone link: every knob has its place, and a tone comes back as it was, without the name of the guitar', () => {
  assert.deepEqual([...LINK_KNOBS].sort(), [...KNOB_KEYS].sort()); // a new knob goes at the end of LINK_KNOBS
  for (const x of [tone(), tone({ scope: 'artist', song: '', name: 'Live ~ loud', device: '', types: undefined }), tone({ params: { gain: 10, bass: 0 } })]) {
    const link = toneLink('https://example.org/', x, own);
    assert.doesNotMatch(decodeURIComponent(link), /red one/);
    const { id: _, at: __, ...got } = read(codeIn(link)!);
    const { id: ___, at: ____, ...sent } = { ...x, guitar: 'sc', artist: x.artist.replace('~', '-'), name: x.name.replace('~', '-') };
    if (!sent.types) delete sent.types;
    assert.deepEqual(got, sent);
  }
  assert.equal(read(toneCode(tone(), own), own[0]).guitar, 'g1'); // the player's own guitar of that type
  assert.ok(toneLink('https://example.org/', tone(), own).length < 300);
});

test('tone link: cut off, changed or newer is refused; an app that escapes the ~ is not', () => {
  const code = toneCode(tone(), own);
  assert.equal(codeIn('Look: https://example.org/#t=' + code + ' nice'), code);
  assert.equal(codeIn('https://example.org/#top'), undefined);
  for (let n = 0; n < code.length; n++) assert.equal(readCode(code.slice(0, n)), 'broken', String(n));
  assert.equal(readCode(code.replace('crunch', 'clean')), 'broken');
  assert.equal(readCode('2~whatever'), 'newer');
  assert.ok(typeof readCode(code.replaceAll('~', '%7E')) === 'object');
});

test('QR code: the same modules as when a reader (ZXing) read it back', () => {
  const sum = (s: string) => createHash('sha256').update(qr(s)!.map((r) => r.map(Number).join('')).join('\n')).digest('hex').slice(0, 16);
  assert.deepEqual(['a', 'https://example.org/#t=' + 'aB3~%\u00e9'.repeat(30), 'x'.repeat(900)].map((s) => [qr(s)!.length, sum(s)]), [[21, '56bb324cb2e86a13'], [57, 'f1480a0321197dbf'], [101, 'aba5d65af81f1e71']]);
  assert.equal(qr('x'.repeat(1300)), undefined);
});
