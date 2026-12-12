// Builds dist/ToneMatch.html: the TypeScript bundle and the CSS inlined into src/index.html, version from package.json.
import { build } from 'esbuild';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const { version } = JSON.parse(await readFile('package.json', 'utf8'));
const result = await build({
  entryPoints: ['src/main.ts'],
  bundle: true,
  format: 'iife',
  target: 'es2022',
  charset: 'utf8',
  legalComments: 'inline',
  write: false,
  logLevel: 'warning',
});
const js = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const css = await readFile('src/style.css', 'utf8');
// replace with functions: the bundle contains "$" sequences that a replacement string would expand
const html = (await readFile('src/index.html', 'utf8'))
  .replaceAll('@VERSION@', () => version)
  .replace('<!-- @style -->\n', () => css)
  .replace('<!-- @script -->', () => js.trimEnd());
await mkdir('dist', { recursive: true });
await writeFile('dist/ToneMatch.html', html);
console.log(`dist/ToneMatch.html: v${version}, ${Math.round(html.length / 1024)} KB`);
