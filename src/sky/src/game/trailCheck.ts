// A flight whose outcome is unknown (the connection dropped, or the service failed: not a refusal) may have
// been written, may not, or may still be writing. «Назад» sent blindly could take off the real previous
// stop (spec F001, criterion 6, clarification 10). So the sky asks the trail first: «Назад» goes to the
// service only when the trail stands at the star of the flight. The same check comes before the next
// flight, which is not sent at all when the trail already stands at its star. The answer transfer of
// B001 1.4 is a flight too, so the same rules cover it.
import type { Before } from './flightMemory';
import type { Arrival, KnowledgeId } from './model';
import type { ServiceTrail, Moves } from './moves';
import type { AtlasApi } from './ports';
import { isRefusal, type Result } from './result';
import type { StarStore } from './stars';

/** «Назад» is not sent: where to stand (`null` — stay), and what to tell. */
export interface Hold {
  readonly stand: ServiceTrail | null;
  readonly before: Before;
  readonly notice: 'flight-not-written' | 'back-failed' | null;
}

/**
 * The move not known to be written, a flight or a «Назад»: the star it leads to, the stop before it, and
 * what stood before it began.
 */
interface Unsettled {
  readonly star: KnowledgeId;
  readonly previous: KnowledgeId | null;
  readonly before: Before;
  /** A flight arrives at a star the saved sky may not know; a «Назад» goes to one it does. */
  readonly flight: boolean;
}

export class TrailCheck {
  private open: Unsettled | null = null;

  constructor(
    private readonly api: Pick<AtlasApi, 'trail' | 'sky'>,
    private readonly moves: Moves,
    private readonly store: Pick<StarStore, 'unvisit' | 'answered'>,
  ) {}

  /** An earlier flight is not known to be written. */
  get unsettled(): boolean {
    return this.open !== null;
  }

  /**
   * Write flight `star` through `call`, after the trail is checked for an earlier flight not known to be
   * written. `null`: the trail already stands at `star`, nothing is sent. Otherwise the answer; one with
   * no word from the service leaves the flight unsettled.
   */
  async flight(
    star: KnowledgeId,
    before: Before,
    call: () => Promise<Result<Arrival>>,
  ): Promise<Result<Arrival> | null> {
    let previous = before.at;
    if (this.open !== null) {
      const trail = await this.read(0);
      if (trail !== null) previous = trail.standingAt;
      if (trail?.standingAt === star) {
        this.moves.learned(trail);
        this.store.answered(star, false); // not sent: no answer will end the wait of the flight begun
        return null;
      }
      if (trail !== null && this.open.star !== star) await this.refreshSky(this.open, trail, null);
    }
    // A new write settles the older flight: its answer says where the service is.
    this.open = null;
    const result = await call();
    if (!result.ok && !isRefusal(result.error)) this.open = { star, previous, before, flight: true };
    return result;
  }

  /**
   * «Назад» from `from` to `target` (`null`: nothing known behind) was answered: one with no word from the
   * service may be written or not, and is settled by the trail before the next write, like a flight.
   */
  backAnswered(
    result: Result<Arrival>,
    target: KnowledgeId | null,
    from: KnowledgeId | null,
    before: Before,
  ): void {
    if (result.ok || isRefusal(result.error) || result.error.code === 'nothing-behind') return;
    if (target !== null) this.open = { star: target, previous: from, before, flight: false };
  }

  /**
   * Before «Назад» `move` is sent: `null` — send it, the flight is written and the author stands at it;
   * otherwise it is not sent and the hold says where the author stands and what to tell.
   */
  async beforeBack(move: number, standing: KnowledgeId | null): Promise<Hold | null> {
    const open = this.open;
    if (open === null) return null;
    const trail = await this.read(move);
    const hold = (notice: Hold['notice'], stand: ServiceTrail | null): Hold => ({
      stand,
      before: open.before,
      notice,
    });
    // A flight made since is the author's latest wish: «Назад» is not sent, and nothing is changed.
    if (this.moves.flownSince(move)) return hold(null, null);
    if (trail === null) return hold('back-failed', null);
    if (trail.standingAt === open.star) {
      this.open = null;
      return standing === open.star ? null : hold(null, trail);
    }
    await this.refreshSky(open, trail, move);
    if (trail.standingAt === open.previous) {
      // The author already stands where the service does: the move was not written, and «Назад» is no
      // different from any other. Otherwise the author is put there first, and may press «Назад» again.
      if (standing === open.previous) {
        this.open = null;
        return null;
      }
      return hold(open.flight ? 'flight-not-written' : 'back-failed', trail);
    }
    this.open = null;
    return hold('back-failed', trail);
  }

  /**
   * The saved sky says whether the visit of a flight not written is kept: a star the author arrived at
   * and the service does not know as visited is dim again. A flight made after `move` keeps its own.
   */
  private async refreshSky(open: Unsettled, trail: ServiceTrail, move: number | null): Promise<void> {
    if (!open.flight || trail.standingAt === open.star) return;
    const sky = await this.api.sky();
    if (!sky.ok || (move !== null && this.moves.flownSince(move))) return;
    if (sky.value.stars.find((s) => s.id === open.star)?.visited === false) this.store.unvisit(open.star);
  }

  /** The trail as the service has it after flight `move` was refused; `null` when unreadable or flown on since. */
  async where(move: number): Promise<ServiceTrail | null> {
    const trail = await this.read(move);
    return this.moves.flownSince(move) ? null : trail;
  }

  /** The sky was entered standing at `at`: the trail, when no move was made and it stands there too. */
  async entry(at: KnowledgeId): Promise<ServiceTrail | null> {
    const trail = await this.read(0);
    if (trail === null || this.moves.made || trail.standingAt !== at) return null;
    this.moves.learned(trail);
    return trail;
  }

  /** The trail as the service has it (`null` when it could not be read); kept unless a flight was made after `move`. */
  private async read(move: number): Promise<ServiceTrail | null> {
    const result = await this.api.trail();
    if (!result.ok) return null;
    if (move !== 0 && !this.moves.flownSince(move)) this.moves.learned(result.value);
    return result.value;
  }
}
