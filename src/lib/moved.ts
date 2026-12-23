// The site's first address stops: the same page is on the new one. The browser keeps saved tones per address, so they do
// not come along by themselves (src/ui/moved.ts says how).

const OLD = /^tonematch\./;

/** The new address for a page on the old one; '' for a page on any other address. */
export function movedTo(href: string): string {
  const url = new URL(href);
  return /^https?:$/.test(url.protocol) && OLD.test(url.hostname) ? `${url.protocol}//${url.host.replace(OLD, 'tonepair.')}/` : '';
}
