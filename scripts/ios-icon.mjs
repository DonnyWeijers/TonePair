// Draws the iOS app icon (ios/TonePairWeb/Assets.xcassets/AppIcon.appiconset): the page's own mark, the amber
// waveform of src/offline.ts, at 1024 px. Three appearances: the default (opaque: App Store icons may not have an
// alpha channel), dark and tinted (transparent; iOS supplies the background). Run: node scripts/ios-icon.mjs
import { chromium } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { deflateSync } from 'node:zlib';

const OUT = 'ios/TonePairWeb/Assets.xcassets/AppIcon.appiconset/';
const SIZE = 1024;
const WAVE = 'M6 17h4l2.5-7 4 14 3-10 2 6 1.5-3H28'; // src/offline.ts, in a 34-unit box

function draw(size, wave, look) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  if (look === 'light') {
    g.fillStyle = '#0b0c0e';
    g.fillRect(0, 0, size, size);
    const glow = g.createRadialGradient(size * 0.72, size * 0.1, 0, size * 0.72, size * 0.1, size * 0.95);
    glow.addColorStop(0, 'rgba(242,169,59,0.22)');
    glow.addColorStop(1, 'rgba(242,169,59,0)');
    g.fillStyle = glow;
    g.fillRect(0, 0, size, size);
  }
  const s = (size * 0.64) / 22; // the wave is 22 units wide
  g.translate(size / 2, size / 2);
  g.scale(s, s);
  g.translate(-17, -17);
  g.lineJoin = g.lineCap = 'round';
  g.lineWidth = 2.3;
  g.strokeStyle = look === 'tinted' ? '#ffffff' : '#f2a93b';
  if (look !== 'tinted') {
    g.shadowColor = 'rgba(242,169,59,0.55)';
    g.shadowBlur = 0.9 * s;
  }
  g.stroke(new Path2D(wave));
  return Array.from(g.getImageData(0, 0, size, size).data);
}

// A PNG from RGBA pixels: colour type 2 (RGB) when opaque is asked, else 6 (RGBA). Filter 0 on every row.
function png(rgba, size, opaque) {
  const ch = opaque ? 3 : 4;
  const raw = Buffer.alloc((size * ch + 1) * size);
  for (let y = 0; y < size; y++) {
    const row = y * (size * ch + 1);
    for (let x = 0; x < size; x++) {
      for (let k = 0; k < ch; k++) raw[row + 1 + x * ch + k] = rgba[(y * size + x) * 4 + k];
    }
  }
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf) => {
    let c = 0xffffffff;
    for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([len, body, sum]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = opaque ? 2 : 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const browser = await chromium.launch();
const page = await browser.newPage();
for (const [look, file] of [['light', 'AppIcon.png'], ['dark', 'AppIcon-dark.png'], ['tinted', 'AppIcon-tinted.png']]) {
  const rgba = await page.evaluate(([fn, size, wave, look]) => new Function('return ' + fn)()(size, wave, look), [
    draw.toString(),
    SIZE,
    WAVE,
    look,
  ]);
  await writeFile(OUT + file, png(rgba, SIZE, look === 'light'));
  console.log(OUT + file);
}
await browser.close();
