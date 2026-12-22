// What the page needs from a device. Kemper Profiler Stage (Web MIDI), Line 6 AMPLIFi FX100 (Web Serial), Line 6 Helix / HX
// (a preset file, ui/devices/helix.ts) and "no device" (set by hand, manual.ts) implement it; the UI asks the current device
// instead of checking which one it is.

import type { ChainItem, Scale } from '../tone/amps.ts';
import type { Settings } from '../tone/data.ts';
import type { Group } from '../tone/params.ts';

export type DeviceId = 'kemper' | 'fx100' | 'helix' | 'midi' | 'manual';

/** A preset file made in the page, for the vendor's editor. */
export interface PresetFile {
  name: string;
  text: string;
}

export type Link =
  | 'none' // no device chosen, or this browser cannot send
  | 'off' // not connected
  | 'target' // connected, but no target chosen yet (Kemper: no rig)
  | 'ready';

export interface Step {
  title: string;
  body: string;
}

/** What changed on the device outside a send: the connection went away, another rig or tone, or something else (a value,
 *  or a check that got no answer). */
export type DeviceChange = 'link' | 'target' | 'other';

export interface Device {
  // Text properties (name, short, sendTo, pill, sendLabel, audioHint) are in the page's language: implement them with t().
  readonly id: DeviceId;
  /** Full name, shown as "for <name>" under the logo (in the page's language). */
  readonly name: string;
  /** Short name used in sentences ("set these values by hand on the <short>"). */
  readonly short: string;
  /** Name in "send to the <sendTo>". */
  readonly sendTo: string;
  /** One line for the first-run card: what the device is and how the tone gets there. */
  readonly blurb: string;
  /** Name on the device chip in the top bar. */
  readonly pill: string;
  /** The name in a problem report, when `name` is the player's own. */
  readonly reportName?: string;
  readonly sendLabel: string;
  /** The main button when `link()` is 'target', and what to do then; left out: choosing a rig. */
  readonly chooseText?: string;
  /** The device gives no answer: a send ends as "sent, not checked". */
  readonly unchecked?: boolean;
  /** Id of the element that shows the connection status. */
  readonly statusId: string;
  /** Matches the device's USB audio input. */
  readonly audioMatch: RegExp;
  /** Shown when the chosen audio input does not look like this device. */
  readonly audioHint: string;

  /** How far the connection is, from the state the device module keeps itself. */
  link(): Link;
  /** The numbered steps to connect, and what to check when the device does not show up; empty when there is nothing
   *  to connect. */
  steps(): Step[];
  help(): string[];
  /** Targets to choose from (Kemper: the rigs) and the chosen one ('' for none); empty for a device without them. */
  targets(): { id: string; label: string }[];
  target(): string;
  /** False when target() is whatever is active on the device (Kemper: "the active rig"), which can change there without
   *  the page knowing. Left out: a send checks that it still is the chosen one. */
  targetFixed?(): boolean;
  /** Chooses a target as the user would; false, and nothing changes, when it is unknown or the device is busy. */
  chooseTarget(id: string): boolean;
  /** Whether a send, scan, diagnosis or read runs: the device, its target and the demo must not change now. */
  busy(): boolean;

  /** Whether this browser can talk to the device at all. */
  canSend(): boolean;
  /** Why it cannot (no Web MIDI / no Web Serial, iPhone/iPad advice). */
  noSendText(): string;
  /** Note under the knobs: what ToneMatch sets and what you choose on the device. */
  noteText(): string;
  /** The knob groups this device has. */
  groups(): Record<string, Group>;
  /** What to raise for a solo, worded for this device (advice only: ToneMatch sets no volume for it). */
  readonly raiseText: string;
  /** The tip of a group, worded for this device. */
  recText(group: string, text: string): string;

  /** The scale of the knobs when it is not 0-10 (the player's own amp); the values are 0-10 inside. */
  scale?(): Scale | undefined;
  /** Whether the values are shaped for the player's own amp (`fold`). */
  adapts?(): boolean;
  /** Shapes a fresh set of values for the player's own amp. `saved`: the values of a remembered tone. */
  fold?(values: Settings, saved?: Settings): void;
  /** The effect blocks a tone type turns on, in signal order, for a device that does not set them itself. */
  chain?(category: string): ChainItem[];

  /** What identifies the target and the way to it, as far as the page knows: another value is another target. */
  targetKey?(): string;
  /** Sends all knobs (the "Send to ..." button). A device with `preset` hands the user a file instead. `only`: the
   *  targetKey() the player agreed to. A device that finds its target out during the send (FX100: the live tone)
   *  stops before the first write when it is another one; the Kemper always sends to the chosen rig or stops. */
  send(only?: string): Promise<void>;
  /** For a device without a connection that imports a preset file (the user imports it with the vendor's editor): the
   *  file for the current knobs. The page then shows a download button, no connection and no live adjusting. */
  preset?(): PresetFile;
  /** Discard verification after a local edit or new suggestion. */
  invalidateCheck(): void;
  /** A knob changed while "Adjust live" is on. */
  liveKnob(group: string, key: string): void;
  /** Live changes that have not left yet: held for a check of the rig or tone, or waiting for their turn. */
  livePending(): boolean;
  /** An effect block was switched while "Adjust live" is on. */
  liveSwitch(group: string, on: boolean): void;
  /** Whether the movable effect blocks get an effect type choice (Kemper: FX_TYPES in params.ts). */
  readonly fxTypes?: boolean;
  /** The effect type of a block changed while "Adjust live" is on. */
  liveType?(group: string): void;
  /** "Adjust live" was switched. */
  onLiveToggle(): void;

  /** Text of the target pill in the top bar (rig or live tone). */
  targetLabel(): string;
  /** Whether the target is ready to receive (lamp of the target pill). */
  targetReady(): boolean;
  /** Whether an error in the status line may light the connection lamp red. */
  errorLed(): boolean;
  /** Enables or disables the device's own buttons, after the device or browser support changed. */
  buttons(ok: boolean): void;
  /** Lets go of the connection before switching to another device. */
  release(): Promise<void>;
  /** What the page and the device said to each other, oldest first, for a problem report (src/report.ts takes the names out). */
  log?(): { title: string; lines: string[] }[];
  /** Sends back the values the device had before a send that stopped partway, through the same guards as send().
   *  Only for a device that reads them first; canSendOld() says whether it has them. */
  sendOld?(): Promise<void>;
  canSendOld?(): boolean;
}
