// Which tests of ci.yml a pull request needs, from the paths it changes (one per line on stdin). Prints the GitHub output `tests`:
// all, no-browser (the page is the same) or none (only texts nothing tests). A path without a line gets all of them, and so does
// every push to main, before the release. The iOS check has its own plan: ios-plan.mjs.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** Read by a test or shown in the page, so not only text. */
const USED = /^(PRIVACY|NOTICE)\.md$|^docs\/tone-file\.md$|^\.github\/workflows\/ci\.yml$/;
const TEXT = /^(docs|\.agent|\.github)\/|^[^/]+\.md$|^ios\/.*\.md$/;
/** Not in the page and not used by the browser tests; test/unit/ci-plan.test.ts checks that. */
const NOT_THE_PAGE = /^(ios|test\/unit)\/|^scripts\/(build-app|ios-icon|ios-plan)\.mjs$|^scripts\/(calibrate|ranges)\.ts$/;

export function plan(paths) {
  const left = paths.filter((p) => p && (USED.test(p) || !TEXT.test(p)));
  if (!paths.some(Boolean)) return { tests: 'all' };
  return { tests: !left.length ? 'none' : left.every((p) => NOT_THE_PAGE.test(p)) ? 'no-browser' : 'all' };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  console.log(`tests=${plan(readFileSync(0, 'utf8').split('\n')).tests}`);
}
