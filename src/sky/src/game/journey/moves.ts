// The moves the author makes (flights and «Назад»), counted when made, and where the service stands. The
// service answers the moves in the order they were made (one write at a time), but the author does not
// wait: these rules say which late answer still stands. Split from the journey to keep it short.

import type { Before } from './flightMemory';
import type { Arrival, KnowledgeId } from '../core/model';
import { fail, isRefusal, type Result } from '../core/result';

/**
 * The answer a «Назад» gives itself when the trail is known to have nothing behind: it asks the service
 * nothing, which would only refuse it (BUG-007).
 */
export const NOTHING_BEHIND: Result<Arrival> = fail('service', '', 'nothing-behind');

/** Where the service has the author, as its last answer said. */
export interface ServiceTrail {
  readonly standingAt: KnowledgeId | null;
  readonly cameFrom: KnowledgeId | null;
}

export class Moves {
  private count = 0;
  /** The last flight's move number. */
  private lastFlight = 0;
  /** The flight that put the author on the current star; 0 when «Назад» or an undone flight did. */
  private standingBy = 0;
  /** Refused flights that a «Назад» pressed on their star has not yet stood in for. */
  private readonly refused = new Set<number>();
  private service: ServiceTrail | null = null;
  private writing: Promise<unknown> = Promise.resolve();
  /** The trail or a «Назад» said nothing is behind, and no flight was made since. */
  private empty = false;
  /** `empty` before the last flight: a refused flight wrote nothing. */
  private emptyBefore = false;
  /** Refused flights that were flown on from: where each began, by its move number. */
  private readonly passedOver = new Map<number, Before>();

  /** Whether the author has moved at all since the sky was entered. */
  get made(): boolean {
    return this.count > 0;
  }

  /** Where the service has the author; `null` when no answer has told it, or one may have been lost. */
  get serviceTrail(): ServiceTrail | null {
    return this.service;
  }

  /** The trail or a «Назад» said nothing is behind the author, and no flight was made since. */
  get nothingBehind(): boolean {
    return this.empty;
  }

  /** Run `call` after every write made before it: the service gets the moves in the order they were made. */
  write<T>(call: () => Promise<T>): Promise<T> {
    const turn = this.writing.then(call);
    this.writing = turn.catch(() => undefined);
    return turn;
  }

  /** A flight begins and puts the author on its star; its move number. */
  flight(): number {
    this.count += 1;
    this.lastFlight = this.count;
    this.standingBy = this.count;
    this.emptyBefore = this.empty;
    this.empty = false;
    return this.count;
  }

  /** The flight that put the author on the current star; 0 when «Назад» or an undone flight did. */
  get standingFlight(): number {
    return this.standingBy;
  }

  /** A «Назад» is pressed: its move number, and the flight that put the author where it was pressed. */
  back(): { readonly move: number; readonly on: number } {
    this.count += 1;
    return { move: this.count, on: this.standingBy };
  }

  /** No move was made after `move`. */
  isLatest(move: number): boolean {
    return this.count === move;
  }

  /** A flight was made after `move`: it is the author's latest wish. A later «Назад» is not: it goes on from `move`. */
  flownSince(move: number): boolean {
    return this.lastFlight > move;
  }

  /** «Назад» or an undone flight has put the author on a star. */
  settled(): void {
    this.standingBy = 0;
  }

  /** Flight `move` was refused by the service. */
  refuse(move: number): void {
    this.refused.add(move);
    if (this.lastFlight === move) this.empty = this.emptyBefore;
  }

  /** «Назад» pressed on flight `on`: true, once, when that flight was refused — the sky has gone back already. */
  takeRefused(on: number): boolean {
    return this.refused.delete(on);
  }

  /** Refused flight `move` had been flown on from: a flight from its star refused later begins at `before`. */
  passOver(move: number, before: Before): void {
    this.passedOver.set(move, before);
  }

  /**
   * Where a refused flight really began: back over the refused flights it was flown on from. Each step
   * goes to an earlier flight, so the walk ends.
   */
  origin(before: Before): Before {
    let at = before;
    for (let next = this.passedOver.get(at.by); next !== undefined; next = this.passedOver.get(at.by))
      at = next;
    return at;
  }

  /**
   * The service answered flight `move` (0: not told): written, refused (it stays where it was), or unknown.
   * Written with nothing behind (the first flight of a session): as the latest flight, nothing is behind
   * the author; as the move just before the latest flight, nothing was behind when it began (BUG-007).
   */
  flightAnswered(result: Result<Arrival>, move = 0): void {
    if (result.ok) {
      this.service = result.value.trail;
      const none = result.value.trail.cameFrom === null;
      // The latest flight; a «Назад» pressed since is answered after it, and its answer has the last word.
      if (move !== 0 && move === this.lastFlight) this.empty = none;
      // Written: a later flight refused gives back what this one left behind, if it was the move just before.
      this.emptyBefore = move !== 0 && move === this.lastFlight - 1 && none;
    } else if (!isRefusal(result.error)) {
      this.service = null;
      // No word: the flight may have been written, so a later flight refused does not give back «nothing
      // behind» either — a «Назад» then asks the service (BUG-007).
      this.emptyBefore = false;
    }
  }

  /** The service answered «Назад» `move`; an answer the sky drops still says where the service is. */
  backAnswered(result: Result<Arrival>, move: number): void {
    const nothing = !result.ok && result.error.code === 'nothing-behind';
    if (result.ok) this.service = result.value.trail;
    else if (nothing && this.service !== null) this.service = { ...this.service, cameFrom: null };
    else if (!nothing) this.service = null;
    // A «Назад» that got no word from the service tells nothing of what is behind; one a flight was made
    // after tells of the trail before that flight, which a refusal of it gives back.
    if (!result.ok && !nothing) return;
    const empty = nothing || (result.ok && result.value.trail.cameFrom === null);
    if (this.flownSince(move)) this.emptyBefore = empty;
    else this.empty = empty;
  }

  /** The trail was read. */
  learned(trail: ServiceTrail): void {
    this.service = trail;
    this.empty = trail.cameFrom === null;
  }
}
