import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

// Hosts the page only links to (opened by the user, never requested by the page itself).
const LINKS = new Set(['music.apple.com', 'github.com']);

test('PRIVACY.md names every host the page code contacts', () => {
  const policy = readFileSync('PRIVACY.md', 'utf8');
  const files = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((f) => /\.(ts|html)$/.test(f));
  const hosts = new Set<string>();
  for (const f of files) {
    const code = readFileSync('src/' + f, 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '')
      .replace(/<!--[\s\S]*?-->/g, '');
    for (const m of code.matchAll(/https:\/\/([a-z0-9.-]+)/gi)) hosts.add(m[1].toLowerCase());
  }
  assert.ok(hosts.size > 0);
  for (const h of hosts) if (!LINKS.has(h)) assert.ok(policy.includes(h), `${h} is contacted but not in PRIVACY.md`);
});
