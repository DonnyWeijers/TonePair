// The FX100 returns a full live tone per read. Never retry a model load, a refusal or a missing value.
import { fxEqual, fxSame, fxValue, type PlanItem } from './plan.ts';
import type { Tone } from './records.ts';

export function sameTarget(a: Tone, b: Tone): boolean {
  return a.name === b.name && a.blocks.length === b.blocks.length &&
    a.blocks.every((block, i) => block.symbol === b.blocks[i].symbol && block.flow === b.blocks[i].flow);
}

export function sameSettings(a: Tone, b: Tone, items: PlanItem[]): boolean {
  return sameTarget(a, b) && items.every(it => fxEqual(fxValue(a, it), fxValue(b, it)));
}

export async function verifyTone(
  target: Tone, plan: PlanItem[], refused: Set<PlanItem>,
  read: () => Promise<Tone>, send: (it: PlanItem) => Promise<boolean>,
): Promise<{ back: Tone; retried: Set<PlanItem> }> {
  const checkedRead = async () => {
    const tone = await read();
    if (!sameTarget(target, tone)) throw new Error('Andere toon of ander model op de FX100. Controle gestopt.');
    return tone;
  };
  let back = await checkedRead();
  const retried = new Set<PlanItem>();
  for (const it of plan) {
    if (refused.has(it) || fxSame(back, it) || fxValue(back, it) === null) continue;
    const second = await checkedRead();
    if (plan.some(p => p !== it && !fxEqual(fxValue(back, p), fxValue(second, p)))) {
      throw new Error('Een andere instelling op de FX100 is gewijzigd. Controle gestopt.');
    }
    const before = fxValue(back, it);
    back = second;
    if (fxSame(back, it) || fxValue(back, it) === null) continue;
    if (before !== fxValue(back, it)) throw new Error('Waarde gewijzigd op de FX100: ' + it.label + '.');
    retried.add(it);
    if (!(await send(it))) refused.add(it);
    const after = await checkedRead();
    if (plan.some(p => p !== it && !fxEqual(fxValue(back, p), fxValue(after, p)))) {
      throw new Error('Andere instelling gewijzigd tijdens de herhaling. Controle gestopt.');
    }
    back = after;
  }
  return { back, retried };
}
