import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AMBER, clampTint, contrast, dominantColour, GLOW_ALPHA, glowOver, tintFor, type RGB } from '../../src/ui/tint.ts';

/** `n` pixels of one colour as canvas RGBA bytes. */
const px = (n: number, c: RGB, a = 255): number[] => Array.from({ length: n }, () => [...c, a]).flat();
const MUTE: RGB = [0xa2, 0xa6, 0xad];

test('dominant colour: the most common coloured pixels win, grey, black and white margins do not count', () => {
  const [r, g, b] = dominantColour([...px(40, [20, 20, 20]), ...px(30, [250, 250, 250]), ...px(20, [200, 40, 40]), ...px(5, [40, 40, 200])])!;
  assert.ok(r > 170 && g < 80 && b < 80, `got ${[r, g, b]}`);
});

test('dominant colour: transparent pixels are ignored', () => {
  const c = dominantColour([...px(50, [30, 200, 60], 0), ...px(10, [200, 60, 30])])!;
  assert.ok(c[0] > 170 && c[1] < 90, `got ${c}`);
});

test('dominant colour: nothing for grey, dark, or too little colour, and for an empty image', () => {
  assert.equal(dominantColour(px(100, [128, 128, 130])), null);
  assert.equal(dominantColour(px(100, [10, 10, 60])), null);
  assert.equal(dominantColour([...px(95, [128, 128, 128]), ...px(5, [220, 40, 40])]), null);
  assert.equal(dominantColour([]), null);
});

test('tint falls back to amber when the cover has no usable colour', () => {
  assert.equal(tintFor(px(100, [128, 128, 130])), `rgb(${AMBER.join(' ')})`);
  assert.equal(tintFor(null), `rgb(${AMBER.join(' ')})`);
  assert.equal(tintFor(px(100, [200, 40, 40])), 'rgb(200 40 40)');
});

test('contrast clamp: small grey and normal text stay at 4.5:1 on the strongest part of the glow', () => {
  assert.ok(contrast([255, 255, 255], [0, 0, 0]) > 20.9);
  for (const c of [[255, 255, 0], [255, 255, 255], [0, 255, 255], [255, 80, 200], AMBER, [30, 120, 255]] as RGB[]) {
    const t = clampTint(c);
    assert.ok(contrast(MUTE, glowOver(t)) >= 4.5, `${c} -> ${t}: ${contrast(MUTE, glowOver(t))}`);
  }
  assert.ok(GLOW_ALPHA > 0 && GLOW_ALPHA < 1);
});

test('contrast clamp: a colour that already passes is left as it is, a bright one keeps its hue', () => {
  assert.deepEqual(clampTint(AMBER), AMBER);
  const [r, g, b] = clampTint([255, 255, 0]);
  assert.ok(r > 0 && r === g && b === 0);
  assert.ok(r < 255);
});
