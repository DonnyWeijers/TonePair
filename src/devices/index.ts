// The devices ToneMatch can send to, and which one is chosen.

import { store } from '../lib/dom.ts';
import { fx100 } from './amplifi/fx100.ts';
import type { Device, DeviceId } from './device.ts';
import { kemper } from './kemper.ts';

export const DEVICES: Record<DeviceId, Device> = { kemper, fx100 };

let current: DeviceId = store.get<string>('device', 'kemper') as DeviceId;
if (!Object.hasOwn(DEVICES, current)) current = 'kemper';

export const dev = (): Device => DEVICES[current];

export function chooseDevice(id: string): void {
  current = Object.hasOwn(DEVICES, id) ? (id as DeviceId) : 'kemper';
  store.set('device', current);
}

/** Status line after a song was found. */
export const readyText = (): string =>
  dev().canSend()
    ? 'Klaar. Pas aan waar nodig en stuur naar de ' + dev().sendTo + '.'
    : 'Klaar. Pas aan waar nodig en stel deze waarden met de hand in op de ' + dev().short + '.';
