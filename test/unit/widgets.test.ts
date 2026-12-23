import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (path: string): string => readFileSync(new URL('../../' + path, import.meta.url), 'utf8');
const folder = (path: string): string[] => readdirSync(new URL('../../' + path, import.meta.url)).filter((f) => f.endsWith('.swift')).map((f) => read(`${path}/${f}`));
/** All code that runs in the widget extension: its own, what it shares with the app, and the data. */
const code = [...folder('ios/TonePairWidgets'), ...folder('ios/TonePair/Shared'), ...folder('ios/Packages/TonePairCore/Sources/TonePairWidgetData')].join('\n');

test('widgets: their code has no way to a device: not the script, no MIDI, no accessory, no network', () => {
  const imports = new Set([...code.matchAll(/^\s*(?:@\w+ )?import (\w+)/gm)].map((m) => m[1]));
  assert.deepEqual([...imports].sort(), ['ActivityKit', 'AppIntents', 'Foundation', 'SwiftUI', 'TonePairWidgetData', 'WidgetKit']);
  assert.doesNotMatch(code, /URLSession|NWConnection|\bEngine\b/);
  const target = read('ios/project.yml').match(/^ {2}TonePairWidgets:\n(?: {4}.*\n| *\n)+/m)?.[0] ?? '';
  assert.deepEqual([...target.matchAll(/- path: (.*)/g)].map((m) => m[1]), ['TonePairWidgets', 'TonePair/Shared', 'TonePair/Resources/Fonts']);
  assert.deepEqual([...target.matchAll(/(?:product|target|sdk): (.*)/g)].map((m) => m[1]), ['TonePairWidgetData', 'WidgetKit.framework', 'SwiftUI.framework']);
  assert.match(read('ios/Packages/TonePairCore/Package.swift'), /\.target\(name: "TonePairWidgetData"\)/); // it needs nothing else
});

test('widgets: no text says Send, and every text has its Dutch', () => {
  const dutch = new Map([...read('ios/TonePair/Shared/nl.lproj/Widgets.strings').matchAll(/^"(.*)" = "(.*)";$/gm)].map((m) => [m[1], m[2]]));
  const texts = [...code.matchAll(/(?:\bw\(|Text\(|LocalizedStringResource\()"((?:[^"\\]|\\\([^)]*\)|\\.)*)"(\)|, table)/g)]
    .filter(([call, , end]) => call.startsWith('w(') || end !== ')')
    .map((m) => m[1].replace(/\\\([^)]*count[^)]*\)/, '%lld').replace(/\\\([^)]*\)/g, '%@'));
  assert.ok(texts.length > 15);
  assert.deepEqual([...new Set(texts)].sort(), [...dutch.keys()].sort());
  for (const [en, nl] of dutch) assert.doesNotMatch(en + nl, /\bsend|stuur/i);
});
