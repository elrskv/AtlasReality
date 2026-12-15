// The one gate of input during the reveal of an answer (spec F001 1.4, clarifications 20 and 27). Gesture and
// key parsing, the controls and the window actions ask it what an input does: in `gather` and `parting` only
// a skip acts (a tap on the sky, Space, Enter, Escape) and the rest is absorbed; in `approach` everything is
// absorbed; otherwise everything passes. A single click is held 320 ms to tell it from a double click: it
// takes the phase counter when it begins and is dropped when the phase changed meanwhile.

import { signal, type ReadonlySignal } from '@preact/signals-core';

export type RevealPhase = 'idle' | 'waiting' | 'held' | 'gather' | 'parting' | 'approach' | 'done';

export type InputKind = 'tap' | 'key-skip' | 'key-other' | 'drag' | 'pinch' | 'wheel' | 'button' | 'card';

/** `pass`: act as usual; `skip`: skip the reveal and absorb the input; `block`: absorb the input. */
export type GateVerdict = 'pass' | 'skip' | 'block';

export class RevealGate {
  private readonly now = signal<RevealPhase>('idle');
  private count = 0;

  /** The phase, for the views. */
  get phase(): ReadonlySignal<RevealPhase> {
    return this.now;
  }

  /** The number of phase changes so far; a delayed click takes it when it begins. */
  get phaseChanged(): number {
    return this.count;
  }

  /** Enter `phase`; the counter moves only when the phase really changes. */
  set(phase: RevealPhase): void {
    if (this.now.peek() === phase) return;
    this.count += 1;
    this.now.value = phase;
  }

  /** What an input of this kind does now. */
  input(kind: InputKind): GateVerdict {
    const phase = this.now.peek();
    if (phase === 'approach') return 'block';
    if (phase === 'gather' || phase === 'parting') {
      return kind === 'tap' || kind === 'key-skip' ? 'skip' : 'block';
    }
    return 'pass';
  }

  /** Whether the phase changed since `token` (the counter taken when a delayed click began). */
  stale(token: number): boolean {
    return token !== this.count;
  }
}
