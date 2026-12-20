// What the reveal's gate (`RevealGate`) means for the gestures (spec F001 1.4, clarification 27): the pieces
// of `Gestures` that depend on the phase of the answer reveal, apart from it so that the gesture rules stay
// readable. In `gather` and `parting` a tap or click on the sky, Space, Enter and Escape skip the reveal and
// the rest of the input is absorbed; in `approach` all of it is. A press or a key begun in such a phase stays
// absorbed until it is let go, even if the phase has passed (`RevealGate.begin` and `end`).

import type { GateVerdict, RevealGate } from '../reveal/revealGate';

/** What the gesture rules take of the gate. */
export type PhaseGate = Pick<
  RevealGate,
  'begin' | 'end' | 'input' | 'stale' | 'phaseChanged' | 'releaseKeys' | 'held'
>;

/** The keys that skip the reveal. */
const SKIP_KEYS: ReadonlySet<string> = new Set(['Space', 'Enter', 'NumpadEnter', 'Escape']);
/** The keys that act in the game; the others belong to the page (Tab, the arrows…) and are never absorbed. */
const GAME_KEYS: ReadonlySet<string> = new Set(['KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyR', 'KeyF']);

export class GestureGate {
  /** The verdict of the press that is on now (`pass` when none, or when it began outside the reveal). */
  private press: GateVerdict = 'pass';
  private skipped = false;

  constructor(
    private readonly gate: PhaseGate,
    /** Skip the reveal; whether there was one. */
    private readonly skip: () => boolean,
  ) {}

  /** The reveal is on: the sky does not move, whatever the hand does. */
  get revealing(): boolean {
    return this.gate.input('drag') !== 'pass';
  }

  /** What a movement of the sky does now: it is absorbed during the reveal and by a press that began in it. */
  get absorbing(): boolean {
    return this.press !== 'pass' || this.revealing;
  }

  /** The first finger or button went down. */
  pressBegan(primary = true): void {
    // Only the primary button (or a finger) skips: a right or a middle button is absorbed like any other input.
    this.press = this.gate.begin(primary ? 'tap' : 'aside');
    this.skipped = false;
  }

  /** The last finger or button came up. */
  pressEnded(): void {
    this.gate.end('tap');
    this.gate.end('aside');
    this.press = 'pass';
  }

  /**
   * A press ended without moving: whether it is a click for the game. A press that began in `gather` or `parting`
   * skips the reveal once; a press that began or ended inside any phase of the reveal acts as nothing.
   */
  clicked(): boolean {
    if (this.press === 'skip' && !this.skipped) {
      this.skipped = true;
      this.skip();
    }
    return !this.absorbing;
  }

  /** The wheel is absorbed during the reveal. */
  get wheelBlocked(): boolean {
    return this.gate.input('wheel') !== 'pass';
  }

  /** The counter a delayed click takes when it begins. */
  token(): number {
    return this.gate.phaseChanged;
  }

  /** The reveal was entered or left since `token`: the click that took it is dropped. */
  stale(token: number): boolean {
    return this.gate.stale(token);
  }

  /**
   * A key went down. `true` — it is absorbed (and was the skip, when it skips); `false` — the game and the page
   * treat it as usual.
   */
  keyDown(code: string): boolean {
    const skips = SKIP_KEYS.has(code);
    if (!skips && !GAME_KEYS.has(code)) return false;
    const verdict = this.gate.begin(skips ? 'key-skip' : 'key-other', code);
    if (verdict === 'skip') this.skip();
    return verdict !== 'pass';
  }

  /** The key `code` began in the reveal and is still down: it is the gate's until it comes up. */
  holds(code: string): boolean {
    return this.gate.held(SKIP_KEYS.has(code) ? 'key-skip' : 'key-other', code);
  }

  /** A key came up; `true` when its press was absorbed, so that the page must not act on its release either. */
  keyUp(code: string): boolean {
    const skips = SKIP_KEYS.has(code);
    if (!skips && !GAME_KEYS.has(code)) return false;
    return this.gate.end(skips ? 'key-skip' : 'key-other', code) === 'block';
  }

  /** The page lost focus: nothing is held any more. */
  releaseAll(): void {
    this.pressEnded();
    this.gate.releaseKeys();
  }
}
