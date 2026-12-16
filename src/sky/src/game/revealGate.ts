// The one gate of input during the reveal of an answer (spec F001 1.4, clarifications 20 and 27). Gesture and
// key parsing, the controls and the window actions ask it what an input does: in `gather` and `parting` only
// a skip acts (a tap on the sky, Space, Enter, Escape) and the rest is absorbed; in `approach` everything is
// absorbed; otherwise everything passes. A skip acts at once: it is never held back for a double-click check.
//
// A single click is held 320 ms to tell it from a double click: it takes the counter when it begins and is
// dropped when the reveal was entered or left meanwhile. The counter moves only on an entry to or an exit
// from the blocking phases (`gather`, `parting`, `approach`), so a move inside them, or between phases
// that block nothing (`waiting` to `held`), does not drop it.
//
// An input begun in a blocked phase stays absorbed until its release, even when the phase has passed by then
// (a key held into `done`, a press in `approach` released in `done`): `begin` and `end` keep that latch.

import { signal, type ReadonlySignal } from '@preact/signals-core';
import type { RevealPhase } from './answerReveal';

export type InputKind =
  'tap' | 'aside' | 'key-skip' | 'key-other' | 'drag' | 'pinch' | 'wheel' | 'button' | 'card';

/** `pass`: act as usual; `skip`: skip the reveal and absorb the input; `block`: absorb the input. */
export type GateVerdict = 'pass' | 'skip' | 'block';

const blocks = (phase: RevealPhase): boolean =>
  phase === 'gather' || phase === 'parting' || phase === 'approach';

export class RevealGate {
  private readonly now = signal<RevealPhase>('idle');
  /** The inputs absorbed until their release, by kind and (for keys) by key code. */
  private readonly absorbed = new Set<string>();
  private count = 0;

  /** The phase, for the views. */
  get phase(): ReadonlySignal<RevealPhase> {
    return this.now;
  }

  /** The number of entries to and exits from the blocking phases; a delayed click takes it when it begins. */
  get phaseChanged(): number {
    return this.count;
  }

  /** Enter `phase`; the counter moves only when a blocking phase is entered or left. */
  set(phase: RevealPhase): void {
    const before = this.now.peek();
    if (before === phase) return;
    if (blocks(before) !== blocks(phase)) this.count += 1;
    this.now.value = phase;
  }

  /** What an input of this kind does now (it does not latch: see `begin`). */
  input(kind: InputKind): GateVerdict {
    const phase = this.now.peek();
    if (phase === 'approach') return 'block';
    if (phase === 'gather' || phase === 'parting') {
      return kind === 'tap' || kind === 'key-skip' ? 'skip' : 'block';
    }
    return 'pass';
  }

  /**
   * An input of this kind begins (a press, a touch, a key down, also a key repeat). A verdict other than `pass`
   * latches the kind: it is absorbed (`block`, the skip acting once) until `end`, whatever the phase becomes.
   */
  begin(kind: InputKind, code = ''): GateVerdict {
    const latch = `${kind}:${code}`;
    if (this.absorbed.has(latch)) return 'block';
    const verdict = this.input(kind);
    if (verdict !== 'pass') this.absorbed.add(latch);
    return verdict;
  }

  /** The input of this kind ends (a release, a key up, a cancel): `block` when it was absorbed, else `pass`. */
  end(kind: InputKind, code = ''): GateVerdict {
    return this.absorbed.delete(`${kind}:${code}`) ? 'block' : 'pass';
  }

  /** Whether this input is still absorbed from its beginning (a key held on past the end of the reveal). */
  held(kind: InputKind, code = ''): boolean {
    return this.absorbed.has(`${kind}:${code}`);
  }

  /** Every key is let go (the page lost focus). */
  releaseKeys(): void {
    for (const latch of [...this.absorbed]) if (latch.startsWith('key-')) this.absorbed.delete(latch);
  }

  /** Whether the reveal was entered or left since `token` (the counter taken when a delayed click began). */
  stale(token: number): boolean {
    return token !== this.count;
  }
}
