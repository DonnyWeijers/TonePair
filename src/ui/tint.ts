// The song header's glow: tinted by the cover's dominant colour, amber when the cover has none.

export type RGB = [number, number, number];

export const AMBER: RGB = [242, 169, 59]; // --accent
/** The strongest the glow gets over the card (the `18%` in `.songhead` in style.css). */
export const GLOW_ALPHA = 0.18;
const CARD: RGB = [0x1b, 0x1e, 0x23]; // --panel2, the lighter end of the card: the worst case for contrast
const TEXT: RGB[] = [[0xa2, 0xa6, 0xad], [0xec, 0xea, 0xe6], AMBER]; // --mute, --ink, --accent

const lin = (v: number): number => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const lum = (c: RGB): number => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);

/** WCAG contrast ratio, 1 to 21. */
export function contrast(a: RGB, b: RGB): number {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** The card colour where the glow is strongest. */
export const glowOver = (tint: RGB): RGB => CARD.map((v, i) => Math.round(v + (tint[i] - v) * GLOW_ALPHA)) as RGB;

/** Dims a colour until the text on the header keeps 4.5:1 where the glow is strongest. */
export function clampTint(tint: RGB): RGB {
  let c = tint;
  while (c.some((v) => v > 0) && TEXT.some((t) => contrast(t, glowOver(c)) < 4.5)) c = c.map((v) => Math.floor(v * 0.94)) as RGB;
  return c;
}

/** The colour most of the cover's coloured pixels share, from canvas RGBA bytes; null when there is none that is
 *  colourful and light enough to tint with (a grey, black, white or dark cover). */
export function dominantColour(px: ArrayLike<number>): RGB | null {
  const bins = new Map<number, [n: number, r: number, g: number, b: number]>();
  let seen = 0;
  for (let i = 0; i + 3 < px.length; i += 4) {
    if (px[i + 3] < 200) continue;
    seen++;
    const [r, g, b] = [px[i], px[i + 1], px[i + 2]];
    const hi = Math.max(r, g, b);
    if (hi < 50 || Math.min(r, g, b) > 225 || (hi - Math.min(r, g, b)) / hi < 0.25) continue;
    const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
    const bin = bins.get(key) ?? [0, 0, 0, 0];
    bin[0]++, (bin[1] += r), (bin[2] += g), (bin[3] += b);
    bins.set(key, bin);
  }
  const best = [...bins.values()].sort((a, b) => b[0] - a[0])[0];
  if (!best || best[0] < seen * 0.1) return null;
  const c = [best[1], best[2], best[3]].map((v) => Math.round(v / best[0])) as RGB;
  return Math.max(...c) < 80 ? null : c;
}

/** The CSS colour for `--tint`: the cover's dominant colour, dimmed for contrast, else amber. */
export const tintFor = (px: ArrayLike<number> | null): string => `rgb(${clampTint((px && dominantColour(px)) || AMBER).join(' ')})`;

/** Sets `--tint` on `el` from the cover at `url`, or back to amber. Reads the pixels of its own copy of the image, so
 *  a host that does not allow it (CORS) only costs the colour, never the cover. `current` says if the song still is
 *  the one this cover is of. */
export function tintFromCover(el: HTMLElement, url: string | undefined, current: () => boolean): void {
  el.style.removeProperty('--tint');
  if (!url) return;
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.referrerPolicy = 'no-referrer';
  img.onload = () => {
    if (!current()) return;
    try {
      const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      ctx.canvas.width = ctx.canvas.height = 32;
      ctx.drawImage(img, 0, 0, 32, 32);
      el.style.setProperty('--tint', tintFor(ctx.getImageData(0, 0, 32, 32).data));
    } catch {
      // tainted canvas: stay amber
    }
  };
  img.src = url;
}
