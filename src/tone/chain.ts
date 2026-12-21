// The signal chain, guitar to speaker: one list for every user of the order (docs/ui-architecture.md, section 6).
// A block is a knob group: the ids are the keys of `G` in params.ts.

export type BlockId = 'in' | 'cmp' | 'drive' | 'amp' | 'eq' | 'cab' | 'mod' | 'dly' | 'rev';

export const CHAIN: readonly BlockId[] = ['in', 'cmp', 'drive', 'amp', 'eq', 'cab', 'mod', 'dly', 'rev'];
