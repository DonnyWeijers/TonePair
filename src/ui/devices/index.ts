// The devices ToneMatch can send to, and which one is chosen.

import { t } from '../../i18n/index.ts';
import { $, store } from '../../lib/dom.ts';
import { fx100 } from './fx100.ts';
import type { Device, DeviceId } from '../../devices/device.ts';
import { helix } from './helix.ts';
import { kemper } from './kemper.ts';
import { midi } from './midi.ts';
import { manual } from './manual.ts';

export const DEVICES: Record<DeviceId, Device> = { kemper, fx100, helix, midi, manual };

/** Without a stored choice: the Kemper where this browser or app can send to it, else "no device", so a first visit
 *  on a phone starts with a usable suggestion instead of an explanation of what the browser cannot do. */
const first = (): DeviceId => (kemper.canSend() ? 'kemper' : 'manual');

let current: DeviceId = store.get<string>('device', '') as DeviceId;
if (!Object.hasOwn(DEVICES, current)) current = first();

export const dev = (): Device => DEVICES[current];

/** The device a saved tone is for, in a few words; empty for a tone of an earlier version, which did not store it. */
export const deviceName = (id: DeviceId | ''): string => (id ? t(`saved.dev.${id}`) : '');

export function chooseDevice(id: string): void {
  current = Object.hasOwn(DEVICES, id) ? (id as DeviceId) : first();
  store.set('device', current);
}

/** Status line after a song was found. */
export const readyText = (): string =>
  dev().preset
    ? t('ready.file', { device: dev().short })
    : dev().canSend()
      ? t($(dev().statusId).classList.contains('ok') ? 'ready.send' : 'ready.connect', { to: dev().sendTo })
      : dev().id === 'manual'
        ? t('ready.manual')
        : t('ready.hand', { device: dev().short });

/** Note under the knobs. Without a connection nothing is sent, so the device's own note (what ToneMatch sets and
 *  reads back) would promise control that is not there. */
export const noteText = (): string => (dev().canSend() || dev().adapts?.() ? dev().noteText() : t('ready.noteManual'));
