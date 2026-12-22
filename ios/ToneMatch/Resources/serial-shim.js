// Web Serial for the ToneMatch page inside the iOS app: navigator.serial backed by the app's ExternalAccessory
// session with the FX100. The app only passes bytes; the page keeps the whole protocol and its safety rules.
(() => {
  const handler = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.tmSerial;
  if (!handler || navigator.serial) return;

  // Native errors arrive as "Name: message"; give them that name so the page's checks (NotFoundError) still work.
  const call = (msg) =>
    handler.postMessage(msg).catch((e) => {
      const text = String((e && e.message) || e);
      const m = /^([A-Za-z]+Error): ?([\s\S]*)$/.exec(text);
      const err = new Error(m ? m[2] : text);
      if (m) err.name = m[1];
      throw err;
    });
  const toB64 = (u8) => {
    let s = '';
    for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    return btoa(s);
  };
  const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

  let ctl = null;
  window.__tmSerialRx = (s) => {
    if (ctl) ctl.enqueue(fromB64(s));
  };
  window.__tmSerialClosed = () => {
    if (ctl) {
      try {
        ctl.close();
      } catch {}
    }
    ctl = null;
  };

  class Port extends EventTarget {
    constructor() {
      super();
      this.readable = null;
      this.writable = null;
    }
    // The FX100's Bluetooth serial service, so the page takes its Bluetooth path.
    getInfo() {
      return { bluetoothServiceClassId: '00001101-0000-1000-8000-00805f9b34fb' };
    }
    async open() {
      // The controller is there before the app opens the session, so no byte can arrive too early.
      this.readable = new ReadableStream({
        start(c) {
          ctl = c;
        },
        cancel() {
          ctl = null;
        },
      });
      this.writable = new WritableStream({ write: (chunk) => call({ op: 'write', data: toB64(chunk) }) });
      try {
        await call({ op: 'open' });
      } catch (e) {
        ctl = null;
        this.readable = null;
        this.writable = null;
        throw e;
      }
    }
    async close() {
      ctl = null;
      this.readable = null;
      this.writable = null;
      await call({ op: 'close' });
    }
  }

  const serial = new EventTarget();
  serial.requestPort = async () => {
    await call({ op: 'request' });
    return new Port();
  };
  serial.getPorts = async () => [];
  Object.defineProperty(Navigator.prototype, 'serial', { get: () => serial, configurable: true });
})();
