// What the iOS check of a pull request has to do, from the paths it changes (one per line on stdin): build the app, and test and
// photograph only what changed. Prints the GitHub output `native`: no, full, or the parts for ONLY in ios/mac-check.sh.
// The full check runs once before a TestFlight build: iOS > Run workflow on main (docs/testing.md).
// The page itself is tested in WebKit by ci.yml.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** Only the website has these. test/unit/ios-plan.test.ts checks that none of them is in the app's script. */
const PAGE = /^(?!src\/ui\/action\.ts$)(src\/(ui|fonts|badges|types)\/|src\/(main|state|offline|audio|demo)\.ts$|src\/[^/]+\.(html|css)$|scripts\/build\.mjs$|tonepair-sw\.js$)/;
/** No app has these. */
const OUTSIDE = /^(docs|test|docker|\.github)\/|^[^/]+\.md$|^ios\/(.*\.md|store\/.*)$|^scripts\/(ci-plan\.mjs|ios-plan\.mjs|calibrate\.ts|ranges\.ts)$/;

const FEW = 'screen:find screen:sent screen:play screen:nl';
/** The first line that fits a path says what it needs. A path without a line gets the full check. */
const PARTS = [
  [/^src\/|^scripts\/build-app\.mjs$|^\.github\/workflows\/ios\.yml$|^ios\/(mac-check|shots)\.sh$|^PRIVACY\.md$/, FEW],
  [/^ios\/(project\.yml|icloud\.yml|setup\.sh)$|^package(-lock)?\.json$|^tsconfig\.json$/, `release ${FEW}`],
  [/^ios\/(TonePairWatch\/|watch-shots\.sh$|Packages\/TonePairCore\/Sources\/TonePairRemote\/)/, 'watch'],
  [/^ios\/(TonePairWidgets\/|UITests\/WidgetTests\.swift$|TonePair\/Shared\/(PlayingActivity|SharedFolder)\.swift$)/, 'widgets screen:widgets screen:widgets-more'],
  [/^ios\/(TonePair\/Shared\/|TonePair\/Sources\/Widget|Packages\/TonePairCore\/Sources\/TonePairWidgetData\/)/, 'screen:widgets screen:widgets-more screen:play'],
  [/^ios\/store-shots\.sh$/, 'store'],
  [/^ios\/UITests\/AuditTests\.swift$/, 'audit'],
  // these have code that only the app with the FX100 link compiles
  [/^ios\/TonePair\/FX100\/|^ios\/TonePair\/Sources\/(Bridge|AppModel)\.swift$/, `release screen:connected ${FEW}`],
  [/^ios\/TonePair\/Sources\/DeviceSheet\.swift$/, 'screen:device screen:connected'],
  [/^ios\/TonePair\/Sources\/(FindScreen|Cover)\.swift$/, 'screen:find screen:music screen:tone'],
  [/^ios\/TonePair\/Sources\/MusicRow\.swift$/, 'screen:find screen:music'],
  [/^ios\/TonePair\/Sources\/(ToneScreen|Dial)\.swift$/, 'screen:tone screen:sent screen:save screen:nl screen:large-tone'],
  [/^ios\/TonePair\/Sources\/GuitarSheet\.swift$/, 'screen:guitar'],
  [/^ios\/TonePair\/Sources\/(MatchScreen|AudioInput|GraphCard)\.swift$/, 'screen:checknew screen:check screen:checkgraph screen:large-check screen:large-checkgraph'],
  [/^ios\/TonePair\/Sources\/MoreSheet\.swift$/, 'screen:more screen:problem screen:icloud'],
  [/^ios\/TonePair\/Sources\/CloudStore\.swift$/, 'screen:icloud screen:icloud-join'],
  [/^ios\/TonePair\/Sources\/MyTones\.swift$/, 'screen:tones screen:save'],
  [/^ios\/TonePair\/Sources\/Setlists\.swift$/, 'screen:setlist screen:play screen:large-play'],
  [/^ios\/TonePair\/|^ios\/Packages\/TonePairCore\/|^ios\/Tests\//, FEW],
];

export function plan(paths) {
  const left = paths.filter((p) => p && (!OUTSIDE.test(p) || p === '.github/workflows/ios.yml' || p === 'PRIVACY.md') && !PAGE.test(p));
  const parts = left.map((p) => PARTS.find(([path]) => path.test(p))?.[1] ?? 'full');
  const native = !left.length ? 'no' : parts.includes('full') ? 'full' : [...new Set(parts.flatMap((p) => p.split(' ')))].join(' ');
  return { native };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  for (const [key, value] of Object.entries(plan(readFileSync(0, 'utf8').split('\n')))) console.log(`${key}=${value}`);
}
