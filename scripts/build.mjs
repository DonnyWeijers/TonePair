// Builds dist/ToneMatch.html: the TypeScript bundle, the CSS and the fonts inlined into src/index.html, version from
// package.json.
import { build } from 'esbuild';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const { version } = JSON.parse(await readFile('package.json', 'utf8'));
// The notices and the license are shown in the page itself: a copy of the page, or the app, comes without the files.
const escape = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const notices = escape(
  [await readFile('NOTICE.md', 'utf8'), await readFile('LICENSE', 'utf8')].map((t) => t.replace(/^\n+|\s+$/g, '')).join('\n\n\n'),
);
// The privacy policy too: App Review wants it reachable in the app (guideline 5.1.1(i)), also offline.
const privacy = escape((await readFile('PRIVACY.md', 'utf8')).trim());
const result = await build({
  entryPoints: ['src/main.ts'],
  bundle: true,
  format: 'iife',
  target: 'es2022',
  charset: 'utf8',
  legalComments: 'inline',
  loader: { '.svg': 'dataurl' },
  write: false,
  logLevel: 'warning',
});
const js = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
// The fonts (src/fonts, see the README there) go in as data URIs: the page stays one file and asks no font server.
const FONTS = [
  ['Inter', 'inter-latin-wght-normal.woff2', '100 900'],
  ['Space Grotesk', 'space-grotesk-latin-wght-normal.woff2', '300 700'],
  ['JetBrains Mono', 'jetbrains-mono-latin-wght-normal.woff2', '100 800'],
];
let fonts = '';
for (const [family, file, weights] of FONTS) {
  const data = (await readFile(`src/fonts/${file}`)).toString('base64');
  fonts += `@font-face{font-family:"${family}";font-style:normal;font-weight:${weights};font-display:swap;` +
    `src:url(data:font/woff2;base64,${data}) format("woff2")}\n`;
}
const css = fonts + (await readFile('src/style.css', 'utf8'));
// replace with functions: the bundle contains "$" sequences that a replacement string would expand
const html = (await readFile('src/index.html', 'utf8'))
  .replaceAll('@VERSION@', () => version)
  .replace('<!-- @notices -->', () => notices)
  .replace('<!-- @privacy -->', () => privacy)
  .replace('<!-- @style -->\n', () => css)
  .replace('<!-- @script -->', () => js.trimEnd());
await mkdir('dist', { recursive: true });
await writeFile('dist/ToneMatch.html', html);
console.log(`dist/ToneMatch.html: v${version}, ${Math.round(html.length / 1024)} KB`);
