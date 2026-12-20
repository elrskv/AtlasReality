// A flight whose outcome is unknown (the connection dropped, or the service failed: not a refusal) may have
// been written, may not, or may still be writing. «Назад» sent blindly could take off the real previous
// stop (spec F001, criterion 6, clarification 10). So the sky asks the trail first: «Назад» goes to the
// service only when the trail stands at the star of the flight. The same check comes before the next
// flight, which is not sent at all when the trail already stands at its star. The answer transfer of
// B001 1.4 is a flight too, so the same rules cover it.
import type { Before, Drawn } from './flightMemory';
import type { Arrival, KnowledgeId } from '../core/model';
import type { ServiceTrail, Moves } from './moves';
import type { AtlasApi } from '../core/ports';
import { isRefusal, type Result } from '../core/result';
import type { StarStore } from '../sky/stars';

/** «Назад» is not sent: where to stand (`null` — stay), and what to tell. */
export interface Hold {
  readonly stand: ServiceTrail | null;
  readonly before: Before;
  readonly notice: 'back-failed' | 'flight-unwritten' | 'back-unwritten' | 'trail-elsewhere' | null;
  /** What the flight not written drew on the trail, to take off as a refused flight is. */
  readonly undraw: Drawing | null;
}

/** What flight `star`, begun at `from`, drew on the trail. */
export interface Drawing {
  readonly star: KnowledgeId;
  readonly from: KnowledgeId | null;
  readonly drawn: Drawn;
}

/**
 * The move not known to be written, a flight or a «Назад»: the star it leads to (`null`: not known, a
 * «Назад» sent when nothing was known of what is behind), the stop before it, and what stood before it began.
 */
interface Unsettled {
  readonly star: KnowledgeId | null;
  readonly previous: KnowledgeId | null;
  readonly before: Before;
  /** A flight arrives at a star the saved sky may not know; a «Назад» goes to one it does. */
  readonly flight: boolean;
  readonly drawn: Drawn;
}

const NOTHING_DRAWN: Drawn = { created: false, threaded: false };

export class TrailCheck {
  private open: Unsettled | null = null;

  constructor(
    private readonly api: Pick<AtlasApi, 'trail' | 'sky'>,
    private readonly moves: Moves,
    private readonly store: Pick<StarStore, 'unvisit' | 'answered' | 'kindle'>,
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
    drawn: Drawn,
    call: () => Promise<Result<Arrival>>,
  ): Promise<Result<Arrival> | null> {
    // Where the service stands when this is written: a «Назад» queued before it may have moved it since the click.
    const known = this.moves.serviceTrail;
    let previous = known === null ? before.at : known.standingAt;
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
    if (!result.ok && !isRefusal(result.error)) this.open = { star, previous, before, flight: true, drawn };
    return result;
  }

  /**
   * «Назад» from `from` to `target` (`null`: not known, nothing was known of what is behind) was answered:
   * one with no word from the service may be written or not, and is settled by the trail before the next
   * write, like a flight.
   */
  backAnswered(
    result: Result<Arrival>,
    target: KnowledgeId | null,
    from: KnowledgeId | null,
    before: Before,
  ): void {
    if (result.ok || isRefusal(result.error) || result.error.code === 'nothing-behind') return;
    this.open = { star: target, previous: from, before, flight: false, drawn: NOTHING_DRAWN };
  }

  /**
   * Before «Назад» `move` is sent: `null` — send it, the flight is written and the author stands at it;
   * otherwise it is not sent and the hold says where the author stands and what to tell.
   */
  async beforeBack(move: number, standing: KnowledgeId | null): Promise<Hold | null> {
    const open = this.open;
    if (open === null) return null;
    const trail = await this.read(move);
    const hold = (notice: Hold['notice'], stand: ServiceTrail | null, undraw?: Drawing): Hold => ({
      stand,
      before: open.before,
      notice,
      undraw: undraw ?? null,
    });
    // A flight made since is the author's latest wish: «Назад» is not sent, and nothing is changed.
    if (this.moves.flownSince(move)) return hold(null, null);
    if (trail === null) return hold('back-failed', null);
    if (open.star === null || trail.standingAt === open.star) {
      // Written, or of a target not known: the service stands where it stands, and the author is put there.
      this.open = null;
      if (open.star !== null) this.store.kindle(open.star); // a star an earlier «Назад» drew dim
      return standing === trail.standingAt ? null : hold(null, trail);
    }
    await this.refreshSky(open, trail, move);
    if (this.moves.flownSince(move)) return hold(null, null);
    if (trail.standingAt === open.previous) {
      // The author already stands where the service does: the move was not written, and «Назад» is no
      // different from any other. Otherwise the author is put there first, and may press «Назад» again.
      if (standing === open.previous) {
        this.open = null;
        return null;
      }
      // The trail was read: the connection is fine, only the move is not written.
      if (!open.flight) return hold('back-unwritten', trail);
      return hold('flight-unwritten', trail, { star: open.star, from: open.before.at, drawn: open.drawn });
    }
    this.open = null;
    return hold('trail-elsewhere', trail);
  }

  /**
   * The saved sky says whether the visit of a flight not written is kept: a star the author arrived at
   * and the service does not know as visited is dim again. A flight made after `move` keeps its own.
   */
  private async refreshSky(open: Unsettled, trail: ServiceTrail, move: number | null): Promise<void> {
    if (!open.flight || open.star === null || trail.standingAt === open.star) return;
    const sky = await this.api.sky();
    if (!sky.ok || (move !== null && this.moves.flownSince(move))) return;
    // The saved sky lists only the stars of the routes and those visited: one it lacks is not visited.
    if (sky.value.stars.find((s) => s.id === open.star)?.visited !== true) this.store.unvisit(open.star);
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
