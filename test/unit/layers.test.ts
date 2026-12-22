import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const SRC = new URL('../../src/', import.meta.url);

test('the devices and the tone rules know nothing of the page: no page module, document or navigator', () => {
  const files = ['devices/', 'tone/'].flatMap((d) =>
    readdirSync(new URL(d, SRC), { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts')).map((f) => d + f));
  assert.ok(files.includes('devices/amplifi/session.ts') && files.includes('tone/data.ts'));
  for (const file of files) {
    const code = readFileSync(new URL(file, SRC), 'utf8').replace(/^\s*(\/\/|\/?\*).*$/gm, '').replace(/^import type .*$/gm, '');
    for (const [, path] of code.matchAll(/(?:from|import|import\()\s*['"](\.[^'"]*)['"]/g)) {
      const to = new URL(path, new URL(file, SRC)).href.slice(SRC.href.length);
      assert.match(to, /^(devices|tone|i18n)\/|^lib\/time\.ts$/, `${file} imports ${to}`);
    }
    assert.doesNotMatch(code, /\b(document|navigator|window|localStorage|sessionStorage)\b(?=\??[.[;])/, file);
  }
});
