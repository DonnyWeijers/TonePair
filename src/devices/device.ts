// What the page needs from a device. Kemper Profiler Stage (Web MIDI), Line 6 AMPLIFi FX100 (Web Serial) and "no
// device" (set by hand, manual.ts) implement it; the UI asks the current device instead of checking which one it is.

import type { Group } from '../tone/params.ts';

export type DeviceId = 'kemper' | 'fx100' | 'manual';

export interface Device {
  readonly id: DeviceId;
  /** Full name, shown as "voor <name>" under the logo. */
  readonly name: string;
  /** Short name used in sentences ("stel deze waarden in op de <short>"). */
  readonly short: string;
  /** Name in "stuur naar de <sendTo>". */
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
  /** The tip of a group, worded for this device. */
  recText(group: string, text: string): string;

  /** Sends all knobs ("Stuur naar ..."). */
  send(): Promise<void>;
  /** Discard verification after a local edit or new suggestion. */
  invalidateCheck(): void;
  /** A knob changed while "Live bijsturen" is on. */
  liveKnob(group: string, key: string): void;
  /** An effect block was switched while "Live bijsturen" is on. */
  liveSwitch(group: string, on: boolean): void;
  /** Whether the movable effect blocks get an effect type choice (Kemper: FX_TYPES in params.ts). */
  readonly fxTypes?: boolean;
  /** The effect type of a block changed while "Live bijsturen" is on. */
  liveType?(group: string): void;
  /** "Live bijsturen" was switched. */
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
