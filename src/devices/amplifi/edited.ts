// Whether the live tone was edited since it was chosen, as a quick stand-in for reading the whole tone (ED_DIRTY). A write of
// TonePair makes the tone edited, and choosing another one on the FX100 should end that: an assumption from the command's name, not
// seen on a real FX100 yet. What the answer looks like is learned: the one right after a write means "edited", and only counts
// on a connection where the FX100 gave exactly one other answer too. Anything else means: not known.

export class EditedSign {
  private readonly answers = new Set<string>();
  private sign: string | null = null;
  private doubt = false;
  /** A send tried to learn it. */
  tried = false;

  /** A new connection. */
  reset(): void {
    this.answers.clear();
    this.sign = null;
    this.doubt = false;
    this.tried = false;
  }

  /** Every answer the FX100 gives, as hex. */
  saw(answer: string): void {
    this.answers.add(answer);
  }

  /** `first` came right after a write that changed the tone, `second` after a read that still found that tone. */
  learn(first: string | null, second: string | null): void {
    this.tried = true;
    if (first === null || second === null) return;
    if (first !== second || (this.sign !== null && this.sign !== first)) this.doubt = true;
    this.sign = first;
  }

  get known(): boolean {
    return !this.doubt && this.sign !== null && this.answers.size === 2;
  }

  /** The tone is still the one TonePair edited, as far as this answer tells. */
  is(answer: string | null): boolean {
    return this.known && answer === this.sign;
  }
}
