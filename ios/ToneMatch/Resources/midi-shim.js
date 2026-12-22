// Web MIDI for the ToneMatch page inside the iOS app: navigator.requestMIDIAccess backed by the app's CoreMIDI
// bridge (MIDIBridge.swift). Only what ToneMatch uses: port maps, statechange, onmidimessage, send. SysEx is always on.
(() => {
  const handler = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.tmMidi;
  if (!handler || navigator.requestMIDIAccess) return;

  // The page shows these errors, so they are in the app's language (window.ToneMatchApp, set before this script).
  const EN = !!window.ToneMatchApp && window.ToneMatchApp.language === 'en';
  const GONE = EN ? 'The MIDI output is not connected' : 'MIDI-uitgang is niet verbonden';
  const LOST = EN ? 'An earlier MIDI message did not arrive: ' : 'Een eerder MIDI-bericht kwam niet aan: ';

  const inputs = new Map();
  const outputs = new Map();
  let access = null;

  class Port extends EventTarget {
    constructor(type, info) {
      super();
      this.type = type;
      this.id = info.id;
      this.name = info.name;
      this.manufacturer = info.manufacturer || '';
      this.version = '';
      this.state = 'connected';
      this.connection = 'closed';
      this.onstatechange = null;
    }
    async open() {
      this.connection = 'open';
      return this;
    }
    async close() {
      this.connection = 'closed';
      return this;
    }
  }
  class Input extends Port {
    constructor(info) {
      super('input', info);
      this.onmidimessage = null;
    }
  }
  class Output extends Port {
    constructor(info) {
      super('output', info);
      this.failed = null;
      this.gen = 0; // counts the refusals the page has seen: answers to messages from before one are old news
    }
    // Web MIDI's send() returns nothing, but CoreMIDI can still refuse the message (port gone, message too large).
    // A refusal is kept and thrown by the next send(), so the page stops there with the reason instead of
    // reporting the following values as sent. The native side sends nothing more to this output after a refusal
    // until the page has seen it ('resume' here), so the rest of a change of several messages (an NRPN is four)
    // cannot land without its first part. A message held back for a refusal this page never saw (a port that came
    // back) counts as one too, so the output is always resumed.
    send(data) {
      if (this.state !== 'connected') throw new DOMException(GONE, 'InvalidStateError');
      if (this.failed) {
        const reason = this.failed;
        this.failed = null;
        this.gen++;
        handler.postMessage({ op: 'resume', id: this.id }).catch(() => {});
        throw new DOMException(LOST + reason, 'InvalidStateError');
      }
      this.connection = 'open';
      const gen = this.gen;
      handler.postMessage({ op: 'send', id: this.id, data: Array.from(data) }).catch((e) => {
        console.warn('MIDI send:', e);
        if (gen !== this.gen || this.failed) return; // the page already saw a refusal for these messages
        this.failed = String((e && e.message) || e).replace(/^[A-Za-z]+Error: ?/, '');
      });
    }
    clear() {}
  }

  const fire = (port) => {
    const ev = new Event('statechange');
    Object.defineProperty(ev, 'port', { value: port });
    if (port.onstatechange) port.onstatechange(ev);
    port.dispatchEvent(ev);
    if (access) {
      if (access.onstatechange) access.onstatechange(ev);
      access.dispatchEvent(ev);
    }
  };
  // Keep the same port object per id: the page compares ports by identity.
  const update = (map, list, Cls) => {
    const now = new Set(list.map((i) => i.id));
    for (const info of list) {
      if (!map.has(info.id)) {
        const p = new Cls(info);
        map.set(info.id, p);
        fire(p);
      }
    }
    for (const [id, p] of map) {
      if (!now.has(id)) {
        map.delete(id);
        p.state = 'disconnected';
        fire(p);
      }
    }
  };

  window.__tmMidiPorts = (ports) => {
    update(inputs, ports.inputs || [], Input);
    update(outputs, ports.outputs || [], Output);
  };
  window.__tmMidiIn = (id, b64) => {
    const p = inputs.get(id);
    if (!p) return;
    const ev = new Event('midimessage');
    Object.defineProperty(ev, 'data', { value: Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)) });
    if (p.onmidimessage) p.onmidimessage(ev);
    p.dispatchEvent(ev);
  };

  const requestMIDIAccess = async () => {
    let ports;
    try {
      ports = await handler.postMessage({ op: 'start' });
    } catch (e) {
      throw new DOMException(String((e && e.message) || e), 'NotSupportedError');
    }
    if (!access) {
      access = new EventTarget();
      access.inputs = inputs;
      access.outputs = outputs;
      access.sysexEnabled = true;
      access.onstatechange = null;
    }
    window.__tmMidiPorts(ports);
    return access;
  };
  Object.defineProperty(Navigator.prototype, 'requestMIDIAccess', { value: requestMIDIAccess, configurable: true });
})();
