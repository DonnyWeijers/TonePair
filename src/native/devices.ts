// The devices of the native app, which one is chosen, and the demo: a simulated Kemper Stage in place of the ports.

import { t, type Key } from '../i18n/index.ts';
import type { Device, DeviceId } from '../devices/device.ts';
import { simulatedStage } from '../devices/kemper-demo.ts';
import type { Context } from './context.ts';
import { createFx100 } from './fx100.ts';
import { createKemper } from './kemper.ts';
import { createMidi } from './midi.ts';
import { createHelix, createManual } from './plain.ts';

const STATE: Record<string, Key> = { none: 'conn.state.none', off: 'conn.state.off', target: 'conn.state.target', ready: 'conn.state.ready' };

export type Devices = ReturnType<typeof createDevices>;

export function createDevices(c: Context) {
  let stage: unknown;
  /** The ports as one device sees them: the app has one MIDIAccess with one listener, and each device needs its own. */
  function ports() {
    let real: MIDIAccess | undefined;
    let mine: MIDIAccess | undefined;
    return () => (c.store.demo ? async () => stage as MIDIAccess : c.host.midi && (async (options?: MIDIOptions) => {
      const access = await c.host.midi!(options);
      if (access !== real) {
        real = access;
        const own = { get inputs() { return access.inputs; }, get outputs() { return access.outputs; }, sysexEnabled: access.sysexEnabled, onstatechange: null };
        mine = own as unknown as MIDIAccess;
        const before = access.onstatechange;
        access.onstatechange = (e) => {
          before?.call(access, e);
          mine?.onstatechange?.(e);
        };
      }
      return mine as MIDIAccess;
    }));
  }
  const midi = ports();
  const kemper = createKemper(c, midi);
  const fx100 = createFx100(c);
  const cc = createMidi(c, ports());
  const manual = createManual(c);
  const all: Record<DeviceId, Device> = { kemper: kemper.device, fx100: fx100.device, helix: createHelix(c), midi: cc.device, manual: manual.device };

  const first = (): DeviceId => (all.kemper.canSend() ? 'kemper' : 'manual');
  let id: DeviceId = c.store.get<string>('device', '') as DeviceId;
  if (!Object.hasOwn(all, id)) id = first();
  const current = (): Device => all[id];

  async function choose(next: string): Promise<boolean> {
    if (!Object.hasOwn(all, next) || current().busy()) return false;
    if (next === id) return true;
    const shaped = !!current().adapts?.();
    if (c.store.demo && next !== 'kemper') await setDemo(false);
    c.live = false;
    for (const d of Object.values(all)) await d.release();
    id = next as DeviceId;
    c.store.set('device', id);
    c.status('send', '');
    c.card.deviceChanged(shaped || !!current().adapts?.());
    kemper.toneChanged();
    c.play.render();
    return true;
  }

  /** The demo starts and ends with nothing connected, so no scan or send of before goes on behind it. */
  async function setDemo(on: boolean): Promise<void> {
    if (on === c.store.demo || current().busy()) return;
    if (on && id !== 'kemper') await choose('kemper');
    c.live = false;
    await kemper.device.release();
    c.store.demo = on;
    stage = on ? simulatedStage() : undefined;
    kemper.load();
    c.send.tellChange('link');
    c.touch(true);
    if (on) await connect();
  }

  function connect(): Promise<void> {
    if (id === 'kemper') return kemper.connect();
    if (id === 'fx100') return fx100.connect();
    if (id === 'midi') return cc.connect();
    return Promise.resolve();
  }

  return {
    current, choose, setDemo, connect, kemper, fx100, cc, manual,
    get: (x: DeviceId): Device => all[x],
    list: () => Object.values(all).map((d) => ({ id: d.id, name: d.name, blurb: d.blurb })),
    /** Another song or tone type on the card. */
    toneChanged(): void {
      kemper.toneChanged();
      fx100.toneChanged();
    },
    view() {
      const d = current();
      const link = d.link();
      const status = id === 'kemper' ? c.statuses.midi : id === 'fx100' ? c.statuses.fx : id === 'midi' ? c.statuses.cc : { text: '', kind: '' as const };
      const linked = link === 'target' || link === 'ready';
      const steps = link === 'none' ? [] : d.steps();
      const now = link === 'ready' ? steps.length : link === 'target' ? steps.length - 1 : 0;
      const connectable = d.canSend() && !d.preset;
      return {
        id, name: d.name, short: d.short, pill: d.pill, blurb: d.blurb, link, busy: d.busy(), status,
        state: d.busy() ? t('conn.state.busy') : link === 'target' && d.chooseText ? `${t('conn.state.ready')}. ${d.chooseText}` : t(STATE[link]),
        /** The word next to the symbol in the toolbar. */
        chip: linked ? d.targetLabel() || d.pill : connectable ? t('chip.off') : d.pill,
        lamp: status.kind === 'err' && d.errorLed() && !linked ? 'err' : link === 'ready' ? 'ok' : link === 'target' ? 'on' : '',
        connect: !connectable ? '' : id === 'fx100' ? t(fx100.linked ? 'fx.disconnect' : 'conn.bt') : t('conn.midi'),
        steps: steps.map((s, i) => ({ ...s, state: i < now ? 'done' : i === now ? 'now' : '' })), help: link === 'none' ? [] : d.help(),
        targets: link === 'target' || link === 'ready' ? d.targets() : [], target: d.target(), targetName: d.targetLabel(),
        demo: c.store.demo, canDemo: id === 'kemper', cannot: d.canSend() || id === 'manual' ? '' : d.noSendText(), file: !!d.preset,
        kemper: id === 'kemper' ? kemper.view() : null, fx100: id === 'fx100' ? fx100.view() : null,
        midi: id === 'midi' ? cc.view() : null, amps: id === 'manual' ? manual.view() : null,
      };
    },
  };
}
