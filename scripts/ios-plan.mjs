// What the iOS check of a pull request has to do, from the paths it changes (one per line on stdin), so a small change does not
// keep the Mac busy for a full check. Prints GitHub outputs: `native` (full, quick or no) and `old`, the app of 1.x (true, false).
// The page itself is tested in WebKit by ci.yml. Main and the check before TestFlight never ask: they do everything.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** Only the website has these. test/unit/ios-plan.test.ts checks that none of them is in the app's script. */
const PAGE = /^(?!src\/ui\/action\.ts$)(src\/(ui|fonts|badges|types)\/|src\/(main|state|offline|audio|demo)\.ts$|src\/[^/]+\.(html|css)$|scripts\/build\.mjs$|tonepair-sw\.js$)/;
/** No app has these. */
const OUTSIDE = /^(docs|test|docker|\.github)\/|^[^/]+\.md$|^ios\/(.*\.md|store\/.*)$/;
/** The app's logic: one script, tested on Linux too. A short look at the app is enough. */
const LOGIC = /^src\//;
/** The app of 1.x: its files, and what it is built with. 2.0 uses some of these too. */
const OLD = /^ios\/(TonePairWeb|Tests)\/|^ios\/(project\.yml|setup\.sh|smoke\.sh)$|^package(-lock)?\.json$|^\.github\/workflows\/ios\.yml$/;

export function plan(paths) {
  const left = paths.filter((p) => p && (!OUTSIDE.test(p) || p === '.github/workflows/ios.yml' || p === 'PRIVACY.md') && !PAGE.test(p));
  return { native: !left.length ? 'no' : left.every((p) => LOGIC.test(p)) ? 'quick' : 'full', old: left.some((p) => OLD.test(p)) };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  for (const [key, value] of Object.entries(plan(readFileSync(0, 'utf8').split('\n')))) console.log(`${key}=${value}`);
}
