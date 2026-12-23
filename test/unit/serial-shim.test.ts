// The sideload app's Web Serial (ios/TonePairWeb/Resources/serial-shim.js) with a stand-in for the app behind it.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const SHIM = readFileSync(new URL('../../ios/TonePairWeb/Resources/serial-shim.js', import.meta.url), 'utf8');

interface Msg { op: string; data?: string }
interface Page { __tmSerialRx(b64: string): void; __tmSerialClosed(): void }

/** Loads the shim in a page of its own. `app` answers its messages, or throws like the app does ("Name: message"). */
function load(app: (m: Msg) => unknown = () => true) {
  const sent: Msg[] = [];
  class Navigator { declare serial: Serial }
  const navigator = new Navigator();
  const window = {
    webkit: { messageHandlers: { tmSerial: { postMessage: async (m: Msg) => { sent.push({ ...m }); return app(m) } } } },
  } as unknown as Page;
  runInNewContext(SHIM, { window, navigator, Navigator, ReadableStream, WritableStream, EventTarget, Uint8Array, Error, atob, btoa });
  return { sent, window, serial: navigator.serial };
}
const b64 = (...bytes: number[]) => btoa(String.fromCharCode(...bytes));

async function opened(app?: (m: Msg) => unknown) {
  const page = load(app);
  const port = await page.serial.requestPort({});
  await port.open({ baudRate: 115200 });
  return { ...page, port, reader: port.readable!.getReader(), writer: port.writable!.getWriter() };
}

test('serial shim: bytes both ways, any value, in order', async () => {
  const p = await opened();
  await p.writer.write(new Uint8Array([0, 85, 255]));
  assert.deepEqual(p.sent, [{ op: 'request' }, { op: 'open' }, { op: 'write', data: b64(0, 85, 255) }]);
  p.window.__tmSerialRx(b64(1, 2));
  p.window.__tmSerialRx(b64(255));
  assert.deepEqual([...(await p.reader.read()).value!], [1, 2]);
  assert.deepEqual([...(await p.reader.read()).value!], [255]);
});

test('serial shim: bytes that arrive while the app still opens the session are kept', async () => {
  let page: Page | undefined;
  const p = load((m) => { if (m.op === 'open') page!.__tmSerialRx(b64(7)); return true });
  page = p.window;
  const port = await p.serial.requestPort({});
  await port.open({ baudRate: 115200 });
  assert.deepEqual([...(await port.readable!.getReader().read()).value!], [7]);
});

test('serial shim: a write the app could not send fails, with the error name from the app', async () => {
  const p = await opened((m) => { if (m.op === 'write') throw new Error('NetworkError: The connection is gone.'); return true });
  await assert.rejects(p.writer.write(new Uint8Array([1])), { name: 'NetworkError', message: 'The connection is gone.' });
});

test('serial shim: the end of the session ends the read; closing drops what still arrives', async () => {
  const p = await opened();
  p.window.__tmSerialClosed();
  assert.equal((await p.reader.read()).done, true);
  p.window.__tmSerialRx(b64(1));
  await p.port.close();
  assert.equal(p.port.readable, null);
  assert.equal(p.sent.at(-1)?.op, 'close');
});

test('serial shim: nothing chosen and a refused open reach the page; the port stays closed', async () => {
  const none = load(() => { throw new Error('NotFoundError: No FX100 found.') });
  await assert.rejects(none.serial.requestPort({}), { name: 'NotFoundError' });
  const p = load((m) => { if (m.op === 'open') throw new Error('NetworkError: did not open'); return true });
  const port = await p.serial.requestPort({});
  await assert.rejects(port.open({ baudRate: 115200 }), { name: 'NetworkError' });
  assert.equal(port.readable, null);
  assert.equal(port.writable, null);
});
