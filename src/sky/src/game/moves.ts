// The moves the author makes (flights and «Назад»), counted when made. The service answers them in the
// order they were made (one write at a time), but the author does not wait: these rules say which late
// answer still stands. Split from the journey to keep it short.

import type { KnowledgeId } from './model';

export class Moves {
  private count = 0;
  /** The last flight's move number. */
  private lastFlight = 0;
  /** The move that put the author on the current star. */
  private standingBy = 0;
  /** The star of a flight the service refused and the sky undid: a «Назад» from it is already done. */
  private undone: KnowledgeId | null = null;

  /** Whether the author has moved at all since the sky was entered. */
  get made(): boolean {
    return this.count > 0;
  }

  /** A flight begins and puts the author on its star; its move number. */
  flight(): number {
    this.count += 1;
    this.lastFlight = this.count;
    this.standingBy = this.count;
    return this.count;
  }

  /** A «Назад» is pressed; its move number. */
  back(): number {
    this.count += 1;
    return this.count;
  }

  /** No move was made after `move`. */
  isLatest(move: number): boolean {
    return this.count === move;
  }

  /** A flight was made after `move`: it is the author's latest wish. A later «Назад» is not: it goes on from `move`. */
  flownSince(move: number): boolean {
    return this.lastFlight > move;
  }

  /** «Назад» `move` has put the author on a star. */
  stoodBy(move: number): void {
    this.standingBy = move;
  }

  /** The author stands where `move` put them. */
  standsBy(move: number): boolean {
    return this.standingBy === move;
  }

  /** The flight to `id` was refused and undone. */
  undo(id: KnowledgeId): void {
    this.undone = id;
  }

  /** «Назад» pressed at `from`: true, once, when the flight to `from` has been undone meanwhile. */
  takeUndone(from: KnowledgeId | null): boolean {
    if (from === null || from !== this.undone) return false;
    this.undone = null;
    return true;
  }

  /** The author has left for another star: an undone flight is behind. */
  left(): void {
    this.undone = null;
  }
}
