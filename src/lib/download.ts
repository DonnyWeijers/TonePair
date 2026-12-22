// Hands a file made in the page to the user: a download, or in the iOS app the share sheet (a web view does not
// download). Nothing is sent anywhere.

import { APP } from './env.ts';

/** Resolves when the file was handed over; the user closing the share sheet is not an error. */
export async function saveFile(name: string, text: string, type = 'application/octet-stream'): Promise<void> {
  const file = new File([text], name, { type });
  if (APP && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
      // the share sheet is not available: download it
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
