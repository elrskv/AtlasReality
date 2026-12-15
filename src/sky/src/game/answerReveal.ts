// The director of the answer reveal (F001 1.4, clarification 27). It owns the order of things from the moment a
// question goes out to the moment the constellation has shown itself: the fog waits, the answer comes, the camera
// gathers over the route, the fog parts star by star, the camera approaches the first star. It moves by
// `advance(seconds)` from the game step and knows the sky only through the ports below.

import { FOG_DISPERSE_SECONDS, paceFor } from './answerFog';
import type { AnswerFog } from './answerFog';
import type { LastAnswer, AnswerStore } from './lastAnswer';
import type { AnsweredQuestion, KnowledgeId, QuestionId } from './model';
import { frontAt, revealTimeline } from './revealTimeline';
import type { RevealTimeline, TimelineOptions } from './revealTimeline';
import type { Vec3 } from './vec';

export type RevealPhase =
  'idle' | 'waiting' | 'held' | 'gather' | 'parting' | 'approach' | 'done' | 'dispersing';

/** How the carried flight is timed: the reveal sets it, so that the flight ends with the approach. */
export interface FlightTiming {
  readonly seconds: number;
}

/** How the service took the flight, as it is known later: not the reveal's business any more. */
export type FlightAnswer = 'ok' | 'refused' | 'unconfirmed';

export interface RevealFlight {
  /** The camera has come (the visible arrival). */
  readonly arrived: Promise<void>;
  /** The service's word on the flight; may come long after the reveal is done. */
  readonly answered: Promise<FlightAnswer>;
}

/** The narrow view of `Journey` the director needs. */
export interface RevealStage {
  /** Puts the constellation of the question on the sky; the places of its steps, in route order. */
  lay(questionId: QuestionId): readonly Vec3[];
  /** The camera goes to the level of the constellation, in `seconds`. */
  frameRoute(questionId: QuestionId, seconds: number): void;
  /** A flight to a star: the trail, the spark, the camera; the same flight as any other. */
  flyTo(id: KnowledgeId, timing: FlightTiming): RevealFlight;
  /** The camera comes to the star where the traveller already stands: no flight is made. */
  lookAt(id: KnowledgeId, seconds: number): void;
  /** The camera is flying. */
  readonly flying: boolean;
  /** A card is open. */
  readonly cardOpen: boolean;
  /** The star where the traveller stands. */
  readonly standingAt: KnowledgeId | null;
}

/** The veil of the star store (`StarStore.veil`, `unveil`). */
export interface StarVeil {
  veil(ids: readonly KnowledgeId[]): void;
  unveil(id: KnowledgeId): void;
}

/** What the sky says of an answer that has come. */
export interface RevealRoute {
  /** The knowledge of every step of the route, in order. */
  readonly steps: readonly KnowledgeId[];
  /** The stars to hide until the fog reaches them (`veiledStars`). */
  readonly veiled: readonly KnowledgeId[];
}

export interface RevealOptions extends TimelineOptions {
  /** The page is a dry run: the record holds the answer itself, as the service keeps nothing. */
  readonly keepAnswer?: boolean;
}

interface Emergence {
  readonly id: KnowledgeId;
  readonly step: number;
}

export class AnswerReveal {
  phase: RevealPhase = 'idle';

  private clock = 0;
  private timeline: RevealTimeline = revealTimeline(0);
  private questionId: QuestionId = 0;
  private route: RevealRoute = { steps: [], veiled: [] };
  private pending: AnsweredQuestion | null = null;
  private schedule: readonly Emergence[] = [];
  private cursor = 0;
  private landed = true;
  private disperseLeft = 0;
  private run = 0;
  private finished: Promise<void> = Promise.resolve();
  private settle: () => void = () => undefined;

  constructor(
    private readonly stage: RevealStage,
    private readonly fog: AnswerFog,
    private readonly veil: StarVeil,
    private readonly store: AnswerStore,
    private readonly options: RevealOptions = {},
  ) {}

  /** A question went out: the fog stands at `at` and waits. */
  waiting(at: Vec3): void {
    if (this.active) return;
    this.fog.standAt(at);
    this.phase = 'waiting';
  }

  /**
   * The answer came (also a late one, found by its number): the record is kept as received at once, then the
   * reveal starts, or is held while a flight or a card is in the way. Fulfilled at `done`.
   */
  arrived(answer: AnsweredQuestion, route: RevealRoute): Promise<void> {
    if (this.active) return this.finished;
    this.run += 1;
    this.questionId = answer.id;
    this.route = route;
    this.pending = answer;
    this.finished = new Promise<void>((resolve) => {
      this.settle = resolve;
    });
    this.save(false);
    this.phase = 'held';
    this.tryGather();
    return this.finished;
  }

  /** No answer: the fog disperses in a second, no star comes. */
  failed(): void {
    if (this.phase !== 'waiting' && this.phase !== 'idle') return;
    this.fog.disperse();
    this.disperseLeft = FOG_DISPERSE_SECONDS;
    this.phase = 'dispersing';
  }

  /** Jumps to the approach; false when there is nothing to skip (not in the gather or the parting). */
  skip(): boolean {
    if (this.phase !== 'gather' && this.phase !== 'parting') return false;
    this.unveilUpTo(this.route.steps.length);
    this.fog.finish();
    this.clock = this.timeline.gatherSeconds + this.timeline.spreadSeconds;
    this.enterApproach();
    return true;
  }

  advance(seconds: number): void {
    if (!(seconds > 0)) return;
    this.fog.advance(seconds);
    if (this.phase === 'held') this.tryGather();
    else if (this.phase === 'dispersing') this.disperse(seconds);
    else if (this.phase === 'gather' || this.phase === 'parting' || this.phase === 'approach') {
      this.clock += seconds;
      this.step();
    }
  }

  private get active(): boolean {
    const phase = this.phase;
    return phase === 'held' || phase === 'gather' || phase === 'parting' || phase === 'approach';
  }

  private disperse(seconds: number): void {
    this.disperseLeft -= seconds;
    if (this.disperseLeft <= 0) this.phase = 'idle';
  }

  private tryGather(): void {
    if (this.stage.flying || this.stage.cardOpen) return;
    this.startGather();
  }

  private startGather(): void {
    const standing = this.stage.standingAt;
    const veiled = this.route.veiled.filter((id) => id !== standing);
    this.timeline = revealTimeline(this.route.steps.length, this.options);
    this.schedule = veiled
      .map((id) => ({ id, step: Math.max(0, this.route.steps.indexOf(id)) }))
      .sort((a, b) => a.step - b.step);
    this.cursor = 0;
    this.clock = 0;
    this.veil.veil(veiled);
    const places = this.stage.lay(this.questionId);
    this.fog.flowTo(places, paceFor(this.timeline.gatherSeconds, this.timeline.stepSeconds));
    this.stage.frameRoute(this.questionId, this.timeline.gatherSeconds);
    this.phase = 'gather';
  }

  private step(): void {
    const timeline = this.timeline;
    if (this.phase === 'gather' && this.clock >= timeline.gatherSeconds) this.phase = 'parting';
    if (this.phase === 'parting') {
      const front = frontAt(timeline, this.clock);
      this.fog.part(front);
      this.unveilUpTo(front);
      if (this.clock >= timeline.gatherSeconds + timeline.spreadSeconds) this.enterApproach();
    }
    if (this.phase === 'approach' && this.clock >= timeline.totalSeconds && this.landed) this.complete();
  }

  /** The stars the front has passed come out of the veil; the schedule was made once, when the route was laid. */
  private unveilUpTo(front: number): void {
    while (this.cursor < this.schedule.length) {
      const next = this.schedule[this.cursor];
      if (next === undefined || !(front > next.step || front >= this.route.steps.length)) return;
      this.veil.unveil(next.id);
      this.cursor += 1;
    }
  }

  private enterApproach(): void {
    this.unveilUpTo(this.route.steps.length);
    this.phase = 'approach';
    const first = this.route.steps[0];
    const seconds = this.timeline.approachSeconds;
    this.landed = true;
    if (first === undefined) return;
    if (first === this.stage.standingAt) {
      this.stage.lookAt(first, seconds);
      return;
    }
    const flight = this.stage.flyTo(first, { seconds });
    const run = this.run;
    this.landed = false;
    const land = (): void => {
      if (this.run === run) this.landed = true;
    };
    flight.arrived.then(land, land);
    flight.answered.catch(() => undefined);
  }

  private complete(): void {
    this.fog.finish();
    this.save(true);
    this.phase = 'done';
    this.settle();
  }

  private save(revealed: boolean): void {
    const record: LastAnswer =
      this.options.keepAnswer === true && this.pending !== null
        ? { questionId: this.questionId, revealed, answer: this.pending }
        : { questionId: this.questionId, revealed };
    this.store.save(record);
  }
}
