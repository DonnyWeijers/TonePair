// Builds dist/core.js: the logic of the native app (src/native/app.ts) as one script for JavaScriptCore.
// Not a part of the website. dist/measure.js is for a test only: the frames of the tone check, which the app makes in Swift
// (Analyser.swift), next to the ones of src/tone/measure.ts.
import { build } from 'esbuild';

const options = {
  bundle: true,
  minify: true,
  format: 'iife',
  target: 'safari18',
  charset: 'utf8',
  logLevel: 'info',
};
await build({ ...options, entryPoints: ['src/native/app.ts'], outfile: 'dist/core.js' });
await build({ ...options, entryPoints: ['src/tone/measure.ts'], outfile: 'dist/measure.js', globalName: 'Measure' });
