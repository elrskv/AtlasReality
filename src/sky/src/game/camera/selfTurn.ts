// Self-turn of the sky (task T43; spec F001 1.1, clarification 5): when the author has not touched the sky
// for a while and nothing flies, the camera slowly turns around the point it looks at, one turn in four
// minutes. It eases in, and any touch stops it at once. Pure logic: seconds in, an angle out; nothing is
// created per frame.

/** Seconds of quiet before the sky starts to turn. */
export const QUIET_SECONDS = 20;
/** Seconds the turn takes to reach its full speed. */
export const EASE_SECONDS = 2;
/** Full angular speed, radians per second: one turn in four minutes. */
export const TURN_SPEED = (Math.PI * 2) / 240;

export class SelfTurn {
  private quiet = 0;

  /** Seconds since the last touch or the end of the last flight. */
  get quietSeconds(): number {
    return this.quiet;
  }

  /** The current angular speed, radians per second; zero until the quiet is long enough. */
  get speed(): number {
    const eased = Math.min(Math.max((this.quiet - QUIET_SECONDS) / EASE_SECONDS, 0), 1);
    return TURN_SPEED * eased * eased * (3 - 2 * eased);
  }

  /** The author touched the sky (a press, a wheel, a key) or a flight began: stop at once, count anew. */
  disturb(): void {
    this.quiet = 0;
  }

  /** Advance by `seconds` and return the angle to turn by; `busy` — a hand holds the sky or a flight is on. */
  advance(seconds: number, busy: boolean): number {
    if (busy) {
      this.quiet = 0;
      return 0;
    }
    this.quiet += Math.max(seconds, 0);
    return this.speed * seconds;
  }
}
