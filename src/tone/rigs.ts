// Which of your rigs fits a tone type best, by its name. The Kemper cannot swap the amp or cabinet of a rig over MIDI
// (they are the profile inside the rig), so ToneMatch picks the rig whose name points to the suggested amp.

import { AMP_WORDS, type Category } from './data.ts';

export interface RigMatch {
  /** Index in the list of rigs. */
  index: number;
  score: number;
  /** The words that matched, as written in AMP_WORDS. */
  words: string[];
}

/** Score of one rig name for a tone type, with the words that matched. */
export function scoreRig(name: string, cat: Category): { score: number; words: string[] } {
  const tokens = name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').split(/[^a-z0-9]+/).filter(Boolean);
  const spaced = ' ' + tokens.join(' ') + ' ';
  const compact = tokens.join('');
  const words: string[] = [];
  let score = 0;
  for (const [word, weight] of AMP_WORDS[cat]) {
    const hit = spaced.includes(' ' + word + ' ') ||
      (/\d/.test(word) && compact.includes(word)) ||
      (word.length >= 5 && !word.includes(' ') && tokens.some((t) => t.startsWith(word)));
    if (hit) {
      score += weight;
      words.push(word);
    }
  }
  return { score, words };
}

/** Rigs that fit the tone type, best first (a tie keeps the order of the list). Rigs without a matching word are left out. */
export function matchRigs(names: string[], cat: Category): RigMatch[] {
  return names
    .map((name, index) => ({ index, ...scoreRig(name, cat) }))
    .filter((m) => m.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index);
}
