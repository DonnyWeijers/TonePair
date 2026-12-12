// FX100 Amp symbols from Amplifree's ModelNames.kt (see NOTICE.md).
import { isCategory, type Category } from '../../tone/data.ts';

const models: Record<Category, readonly string[]> = {
  clean: ['Line6SuperClean', 'DoubleVerb'],
  edge: ['ClassA30TopBoost', 'BlackfaceLux'],
  crunch: ['BritPlexiLead100', 'BritPlexi45'],
  rhythm_drive: ['BritGainJ800', 'BritGainJ900Dist'],
  lead: ['BritGainJ2000', 'BritGainSilverJ'],
  high_gain: ['TreadplateDual', 'Line6Insane'],
};

export function suggestedAmp(category: string, ids: ReadonlyMap<string, number>): string | undefined {
  return isCategory(category) ? models[category].find((name) => ids.has(name)) : undefined;
}

export const isAmpModel = (symbol: string): boolean => Object.values(models).some((list) => list.includes(symbol));
