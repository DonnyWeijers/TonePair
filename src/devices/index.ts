// The devices ToneMatch can send to, and which one is chosen.

import { store } from '../lib/dom.ts';
import { fx100 } from './amplifi/fx100.ts';
import type { Device, DeviceId } from './device.ts';
import { kemper } from './kemper.ts';
import { manual } from './manual.ts';

export const DEVICES: Record<DeviceId, Device> = { kemper, fx100, manual };

/** Without a stored choice: the Kemper where this browser or app can send to it, else "no device", so a first visit
 *  on a phone starts with a usable suggestion instead of an explanation of what the browser cannot do. */
const first = (): DeviceId => (kemper.canSend() ? 'kemper' : 'manual');

let current: DeviceId = store.get<string>('device', '') as DeviceId;
if (!Object.hasOwn(DEVICES, current)) current = first();

export const dev = (): Device => DEVICES[current];

export function chooseDevice(id: string): void {
  current = Object.hasOwn(DEVICES, id) ? (id as DeviceId) : first();
  store.set('device', current);
}

/** Status line after a song was found. */
export const readyText = (): string =>
  dev().canSend()
    ? 'Klaar. Pas aan waar nodig en stuur naar de ' + dev().sendTo + '.'
    : dev().id === 'manual'
      ? 'Klaar. Pas aan waar nodig en neem de waarden over op je versterker.'
      : 'Klaar. Pas aan waar nodig en stel deze waarden met de hand in op de ' + dev().short + '.';

/** Note under the knobs. Without a connection nothing is sent, so the device's own note (what ToneMatch sets and
 *  reads back) would promise control that is not there. */
export const noteText = (): string =>
  dev().canSend()
    ? dev().noteText()
    : 'Neem deze waarden met de hand over (0 = dicht, 10 = helemaal open). Versterker, cab en effecttypes kies je zelf; de tips per blok zeggen wat past.';
