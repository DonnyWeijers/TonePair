// Browser APIs that TypeScript's DOM library does not (yet) describe. Only what ToneMatch uses.

// Web Serial (Chrome/Edge 117+ on desktop with Bluetooth RFCOMM, Chrome 138+ on Android)
interface SerialPortInfo {
  usbVendorId?: number;
  usbProductId?: number;
  bluetoothServiceClassId?: number | string;
}
interface SerialPortFilter {
  usbVendorId?: number;
  usbProductId?: number;
  bluetoothServiceClassId?: number | string;
}
interface SerialPortRequestOptions {
  filters?: SerialPortFilter[];
  allowedBluetoothServiceClassIds?: (number | string)[];
}
interface SerialOptions {
  baudRate: number;
}
interface SerialPort extends EventTarget {
  readonly readable: ReadableStream<Uint8Array> | null;
  readonly writable: WritableStream<Uint8Array> | null;
  open(options: SerialOptions): Promise<void>;
  close(): Promise<void>;
  getInfo?(): SerialPortInfo;
}
interface Serial extends EventTarget {
  requestPort(options?: SerialPortRequestOptions): Promise<SerialPort>;
  getPorts(): Promise<SerialPort[]>;
}

// User-Agent Client Hints (Chromium only)
interface NavigatorUAData {
  readonly platform: string;
  readonly brands: { brand: string; version: string }[];
}

interface Navigator {
  readonly serial?: Serial;
  readonly userAgentData?: NavigatorUAData;
}

// Set by the ToneMatch iOS app before the page loads (ios/ToneMatch/Sources/PageView.swift).
interface Window {
  /** `language`: the app's language (nl or en), so the page speaks it too; older apps leave it out.
   *  `hears`: the app can hear which song is playing (iOS 17 and newer). */
  readonly ToneMatchApp?: { readonly platform: string; readonly version: string; readonly language?: string; readonly hears?: boolean };
  /** The app's message handlers (WKScriptMessageHandlerWithReply): tmApp, tmMidi and, in the sideload app, tmSerial. */
  readonly webkit?: { readonly messageHandlers?: Record<string, { postMessage(message: unknown): Promise<unknown> } | undefined> };
  /** Set by the page in the app (src/ui/native.ts): the app's connection screen calls it with an action. */
  ToneMatchNative?: { readonly connection: (action: import('../ui/native.ts').ConnectionAction) => boolean };
  /** The app's shortcuts (src/ui/shortcuts.ts). */
  ToneMatchShortcut?: (action: string, name?: string) => Promise<{ ok: boolean; text: string }>;
}
