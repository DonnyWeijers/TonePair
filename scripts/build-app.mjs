// Builds dist/core.js: the logic of the native app (src/native/app.ts) as one script for JavaScriptCore.
// Not a part of the website.
import { build } from 'esbuild';

await build({
  entryPoints: ['src/native/app.ts'],
  outfile: 'dist/core.js',
  bundle: true,
  minify: true,
  format: 'iife',
  target: 'safari18',
  charset: 'utf8',
  logLevel: 'info',
});
