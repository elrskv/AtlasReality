// «Назад» as the journey writes it (use case 9, clarification 10): one turn of the write queue. Split from
// the journey to keep it short; the journey gives what it holds through `BackHost`.
import type { Signal } from '@preact/signals-core';
import type { Before } from './flightMemory';
import { remember } from './flightMemory';
import type { Framing } from '../camera/framing';
import type { ConstellationInfo, KnowledgeId, KnowledgeView, KnownStar, LinkFamily } from '../core/model';
import { NOTHING_BEHIND, type Moves, type ServiceTrail } from './moves';
import { unconfirmed, type Notice } from './flightNotice';
import type { AtlasApi } from '../core/ports';
import { isRefusal } from '../core/result';
import type { Spark } from '../camera/spark';
import type { Star, StarStore } from '../sky/stars';
import type { Drawing, TrailCheck } from './trailCheck';
import type { TrailMarks } from './trailMarks';

/** What the journey holds and does that «Назад» needs. */
export interface BackHost {
  readonly moves: Moves;
  readonly check: TrailCheck;
  readonly api: Pick<AtlasApi, 'back'>;
  readonly store: StarStore;
  readonly spark: Spark;
  readonly framing: Framing;
  readonly marks: Pick<TrailMarks, 'forget' | 'unpass'>;
  readonly standing: Signal<KnowledgeId | null>;
  readonly came: Signal<KnowledgeId | null>;
  readonly problem: Signal<Notice | null>;
  readonly view: Signal<KnowledgeView | null>;
  readonly routes: Signal<readonly ConstellationInfo[]>;
  standAt(at: ServiceTrail, before: Before): void;
  look(id: KnowledgeId): Promise<void>;
  travel(star: Star, family: LinkFamily | null): boolean;
  show(view: KnowledgeView): void;
  placeNear(basics: KnownStar): Star | undefined;
}

/** What a flight drew on the trail goes when the flight was not written. */
export function undraw(marks: Pick<TrailMarks, 'forget' | 'unpass'>, drawing: Drawing): void {
  if (drawing.drawn.created) marks.forget(drawing.star);
  else if (drawing.drawn.threaded) marks.unpass(drawing.from, drawing.star);
}

/**
 * «Назад» got no word (clarification 10): the author is at the previous star on the screen, as the move is shown
 * as done; the trail settles it before the next write (`TrailCheck.backAnswered`). With no previous star known the
 * author stays, and is told.
 */
function goBackLocally(host: BackHost, previous: KnowledgeId | null, notice: Notice): void {
  const star = previous === null ? undefined : host.store.get(previous);
  if (star !== undefined) {
    host.moves.settled();
    host.travel(star, null);
    // What is behind the previous star is not known until the trail is read.
    host.came.value = null;
  }
  host.problem.value = notice;
}

/** «Назад» `move`, pressed on flight `on`, when its turn comes. */
export async function backMove(host: BackHost, move: number, on: number): Promise<void> {
  const { moves, check } = host;
  // The flight this was pressed after was refused while it waited: the traveller is back already.
  if (moves.takeRefused(on)) return;
  // A flight not known to be written: the trail tells first. «Назад» not sent: stand where the service is.
  const hold = check.unsettled ? await check.beforeBack(move, host.standing.value) : null;
  if (hold !== null) {
    // A flight made while the trail was asked is the author's latest wish: nothing is changed.
    if (hold.stand !== null && !moves.flownSince(move)) {
      if (hold.undraw !== null) undraw(host.marks, hold.undraw);
      host.standAt(hold.stand, hold.before);
    }
    if (hold.notice !== null) host.problem.value = hold.notice;
    return;
  }
  // The trail showed nothing behind, and no flight was written since: the service is not asked (BUG-007).
  const { from, came } = { from: host.standing.value, came: host.came.value };
  const result = moves.nothingBehind ? NOTHING_BEHIND : await host.api.back();
  moves.backAnswered(result, move);
  check.backAnswered(result, came, from, remember(from, came, 0, host.spark, host.framing));
  // A flight made after this is the author's latest wish. A later «Назад» goes on from here: it waits
  // behind this one at the service too.
  if (moves.flownSince(move)) return;
  if (!result.ok) {
    if (result.error.code === 'nothing-behind') {
      host.came.value = null;
      host.framing.drawBack('star', host.standing.value, host.routes.value, host.store);
    } else if (isRefusal(result.error)) host.problem.value = 'back-refused';
    else goBackLocally(host, came, unconfirmed('back', result.error));
    // A flight answered while this waited was not shown: it was not the latest move.
    const at = host.standing.value;
    if (host.view.value === null && at !== null) void host.look(at);
    return;
  }
  // The service moved the author back: go there, placing the star if the sky lacks it.
  const { trail, knowledge } = result.value;
  moves.settled();
  const to = trail.standingAt;
  const star = to === null ? undefined : (host.store.get(to) ?? host.placeNear(knowledge.star));
  if (star === undefined) {
    host.framing.drawBack('star', host.standing.value, host.routes.value, host.store);
    return;
  }
  host.travel(star, null);
  host.came.value = trail.cameFrom;
  host.show(knowledge);
}
