// An SVG file as a data URI (esbuild's dataurl loader, scripts/build.mjs).
declare module '*.svg' {
  const url: string;
  export default url;
}
