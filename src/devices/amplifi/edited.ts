// Whether the live tone was edited since it was chosen, as a quick stand-in for reading the whole tone (ED_DIRTY). A write of
// TonePair makes the tone edited, and choosing another one on the FX100 should end that: an assumption from the command's name,
// not seen on a real FX100 yet. So nothing is trusted before this FX100 showed it, on this connection: the answer right after a
// write is learned as "edited", and only counts after a send to another tone where the answer went from something else to that
// same "edited". Anything else means: not known, and live editing goes off. What this cannot tell apart is an answer that goes
// back by itself after a while.

export class EditedSign {
  private readonly answers = new Set<string>();
  private sign: string | null = null;
  private doubt = false;
  /** The tone it was learned on, and whether choosing another one changed the answer. */
  private tone = '';
  private proven = false;
  /** A send had the chance to learn it. */
  tried = false;

  /** A new connection. */
  reset(): void {
    this.answers.clear();
    this.sign = null;
    this.doubt = false;
    this.tried = false;
    this.tone = '';
    this.proven = false;
  }

  /** Every answer the FX100 gives, as hex. */
  saw(answer: string): void {
    this.answers.add(answer);
  }

  /** A send to `tone`: `before` came before its first write, `first` right after a write that changed the tone, `second` after a read that still found that tone. */
  learn(before: string | null, first: string | null, second: string | null, tone: string): void {
    if (first === null || second === null) return;
    if (first !== second || (this.sign !== null && this.sign !== first)) this.doubt = true;
    if (this.sign === first && before !== null && before !== first && tone !== this.tone) this.proven = true;
    this.sign = first;
    this.tone = tone;
  }

  get known(): boolean {
    return this.proven && !this.doubt && this.sign !== null && this.answers.size === 2;
  }

  /** The tone is still the one TonePair edited, as far as this answer tells. */
  is(answer: string | null): boolean {
    return this.known && answer === this.sign;
  }
}
