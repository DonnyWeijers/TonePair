// What the page needs from a device. Kemper Profiler Stage (Web MIDI), Line 6 AMPLIFi FX100 (Web Serial) and "no
// device" (set by hand, manual.ts) implement it; the UI asks the current device instead of checking which one it is.

import type { ChainItem, Scale } from '../tone/amps.ts';
import type { Settings } from '../tone/data.ts';
import type { Group } from '../tone/params.ts';

export type DeviceId = 'kemper' | 'fx100' | 'manual';

export interface Device {
  // Text properties (name, short, sendTo, pill, sendLabel, audioHint) are in the page's language: implement them with t().
  readonly id: DeviceId;
  /** Full name, shown as "for <name>" under the logo (in the page's language). */
  readonly name: string;
  /** Short name used in sentences ("set these values by hand on the <short>"). */
  readonly short: string;
  /** Name in "send to the <sendTo>". */
  readonly sendTo: string;
  /** Label of the connection pill in the top bar. */
  readonly pill: string;
  readonly sendLabel: string;
  /** Id of the element that shows the connection status. */
  readonly statusId: string;
  /** Matches the device's USB audio input. */
  readonly audioMatch: RegExp;
  /** Shown when the chosen audio input does not look like this device. */
  readonly audioHint: string;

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

  /** Sends all knobs (the "Send to ..." button). */
  send(): Promise<void>;
  /** Discard verification after a local edit or new suggestion. */
  invalidateCheck(): void;
  /** A knob changed while "Adjust live" is on. */
  liveKnob(group: string, key: string): void;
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
}
