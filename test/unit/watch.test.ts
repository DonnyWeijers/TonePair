import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (path: string): string => readFileSync(new URL('../../' + path, import.meta.url), 'utf8');
const folder = (path: string): string => readdirSync(new URL('../../' + path, import.meta.url)).filter((f) => f.endsWith('.swift')).map((f) => read(`${path}/${f}`)).join('\n');
const watch = folder('ios/TonePairWatch/Sources');
const messages = folder('ios/Packages/TonePairCore/Sources/TonePairRemote');

test('watch: it can only ask the iPhone, and nothing on either side is kept for later', () => {
  const imports = new Set([...(watch + '\n' + messages).matchAll(/^\s*(?:@\w+ )?import (\w+)/gm)].map((m) => m[1]));
  assert.deepEqual([...imports].sort(), ['Foundation', 'Observation', 'SwiftUI', 'TonePairRemote', 'WatchConnectivity', 'WatchKit']);
  const target = read('ios/project.yml').match(/^ {2}TonePairWatch:\n(?: {4}.*\n| *\n)+/m)?.[0] ?? '';
  assert.deepEqual([...target.matchAll(/product: (.*)/g)].map((m) => m[1]), ['TonePairRemote']);
  assert.match(read('ios/Packages/TonePairCore/Package.swift'), /\.target\(name: "TonePairRemote"\)/); // it needs nothing else
  // Watch Connectivity keeps these until the other side is there; sendMessageData fails instead
  assert.doesNotMatch(watch + messages + read('ios/TonePair/Sources/WatchRemote.swift'), /transferUserInfo|transferCurrentComplication|transferFile|updateApplicationContext|URLSession|NWConnection/);
});

test('watch: every text has its Dutch', () => {
  const dutch = new Map([...read('ios/TonePairWatch/nl.lproj/Localizable.strings').matchAll(/^"(.*)" = "(.*)";$/gm)].map((m) => [m[1], m[2]]));
  const code = watch.split('#if DEBUG\n  extension Remote')[0];
  const texts = [...code.matchAll(/(?:\bText\(|Label\(|title: |text: )"((?:[^"\\]|\\\([^)]*\))*)"/g)].map((m) => m[1].replace(/\\\([^)]*\)/g, (value) => (/\+ 1|count/.test(value) ? '%lld' : '%@')));
  assert.deepEqual([...new Set(texts)].sort(), [...dutch.keys()].sort());
});
