// The director of the answer reveal (F001 1.4, clarification 27). It owns the order of things from the moment a
// question goes out to the moment the constellation has shown itself: the fog waits, the answer comes, the camera
// gathers over the route, the fog parts star by star, the camera approaches the first star. It moves by
// `advance(seconds)` from the game step and knows the sky only through the ports below.
//
// The answer comes in two calls: `received` keeps the record at once (before the sky is read), `laid` starts
// the reveal when the sky has the route (or holds it while a flight or a card is in the way).

import { signal, type ReadonlySignal } from '@preact/signals-core';
import { FOG_DISPERSE_SECONDS, paceFor } from './answerFog';
import type { AnswerFog } from './answerFog';
import type { ViewMemory } from '../camera/framing';
import type { LastAnswer, AnswerStore } from './lastAnswer';
import type { AnsweredQuestion, KnowledgeId, QuestionId } from '../core/model';
import { emergenceOf } from './revealEngine';
import type { RevealEngine } from './revealEngine';
import { frontAt, revealTimeline } from './revealTimeline';
import type { RevealTimeline, TimelineOptions } from './revealTimeline';
import type { Vec3 } from '../core/vec';

export type RevealPhase =
  'idle' | 'waiting' | 'held' | 'gather' | 'parting' | 'approach' | 'done' | 'dispersing';

/** The longest the approach waits for a camera that has not come, after its own time is up. */
export const LANDING_MARGIN_SECONDS = 2;

/** How the carried flight is timed: the reveal sets it, so that the flight ends with the approach. */
export interface FlightTiming {
  readonly seconds: number;
  /** The camera's view from before the gather framed the route: a refused flight puts the camera back to it. */
  readonly view?: ViewMemory;
}

/** How the service took the flight, as it is known later: not the reveal's business any more. */
export type FlightAnswer = 'ok' | 'refused' | 'unconfirmed';

export interface RevealFlight {
  /**
   * The camera has come (the visible arrival). It always settles: also when the service refuses the flight
   * and when another flight replaces it. The reveal does not trust that blindly: it ends by its time limit.
   */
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

/**
 * The veil of the star store: `veil` hides, then either `unveil` shows one star (a change of the store's revision
 * at each step) or `lift` shows all at once, the engine's moments keeping them out of the fog, and `settle` tells
 * the fog has passed one (plan item 10).
 */
export interface StarVeil {
  veil(ids: readonly KnowledgeId[]): void;
  unveil(id: KnowledgeId): void;
  lift(ids: readonly KnowledgeId[], conceal: boolean): void;
  settle(id: KnowledgeId): void;
}

/** What the sky says of an answer that has come. */
export interface RevealRoute {
  /** The knowledge of every step of the route, in order. */
  readonly steps: readonly KnowledgeId[];
  /** The stars to hide until the fog reaches them (`veiledStars`); asked when the gather starts, not before. */
  veiled(): readonly KnowledgeId[];
  /** The number the constellation lies on the sky under, when it is not the answer's own (a dry run's). */
  readonly questionId?: QuestionId;
  /** The threads of its steps the sky did not have before (plan item 9): they come out with their steps. */
  readonly fresh?: readonly (readonly [KnowledgeId, KnowledgeId])[];
}

export interface RevealOptions extends TimelineOptions {
  /** The page is a dry run: the record holds the answer itself, as the service keeps nothing. */
  readonly keepAnswer?: boolean;
  /** The engine's side: the fog drawn or not, the moments the stars and threads come out. */
  readonly engine?: RevealEngine;
  /** The transfer begins: the author opens the route of `questionId` at its first star (`answerOpened`). */
  readonly opened?: (questionId: QuestionId) => void;
}

interface Emergence {
  readonly id: KnowledgeId;
  readonly step: number;
}

/** An answer laid on the sky: shown now, held for the camera, or queued behind the one being shown. */
interface Run {
  readonly answer: AnsweredQuestion;
  readonly route: RevealRoute;
  readonly finished: Promise<void>;
  readonly settle: () => void;
}

function makeRun(answer: AnsweredQuestion, route: RevealRoute): Run {
  let settle: () => void = () => undefined;
  const finished = new Promise<void>((resolve) => {
    settle = resolve;
  });
  return { answer, route, finished, settle };
}

export class AnswerReveal {
  private readonly now = signal<RevealPhase>('idle');
  /** The phase as a signal, for the input gate and the views. */
  readonly phases: ReadonlySignal<RevealPhase> = this.now;

  private clock = 0;
  private fogOn = false;
  private timeline: RevealTimeline = revealTimeline(0);
  private run: Run | null = null;
  private queued: Run | null = null;
  private incoming: AnsweredQuestion | null = null;
  private newQuestion = false;
  private schedule: readonly Emergence[] = [];
  private cursor = 0;
  /** The veil was lifted at once at the gather (an engine draws the moments); the steps only settle. */
  private lifted = false;
  private landed = true;
  private flight: RevealFlight | null = null;
  private disperseLeft = 0;

  constructor(
    private readonly stage: RevealStage,
    private readonly fog: AnswerFog,
    private readonly veil: StarVeil,
    private readonly store: AnswerStore,
    private readonly options: RevealOptions = {},
  ) {}

  get phase(): RevealPhase {
    return this.now.value;
  }

  set phase(phase: RevealPhase) {
    this.now.value = phase;
  }

  /** Share 0-1 of the reveal gone: the clock over the whole run while it goes, 1 once done, 0 before it. */
  get progress(): number {
    if (this.phase === 'done') return 1;
    if (this.phase !== 'gather' && this.phase !== 'parting' && this.phase !== 'approach') return 0;
    const total = this.timeline.totalSeconds;
    return total > 0 ? Math.min(1, this.clock / total) : 1;
  }

  /** The question whose answer is being shown or held; `null` before any. */
  get question(): QuestionId | null {
    return this.run === null ? null : this.constellation;
  }

  /** A question went out: the fog stands at `at` and waits (over a held answer too, which the new one replaces). */
  waiting(at: Vec3): void {
    if (this.phase === 'held') {
      this.newQuestion = true;
      this.fog.standAt(at);
    } else if (!this.active) {
      this.fog.standAt(at);
      this.phase = 'waiting';
    }
    this.showFog();
  }

  /** `?debug`, the meter's «Туман ответа»: the fog stands at `at` with no question, until `releaseFog`. */
  holdFog(at: Vec3): void {
    this.fog.standAt(at);
    this.showFog();
  }

  /** The held fog goes out. */
  releaseFog(): void {
    this.fog.disperse();
    this.showFog();
  }

  /** The answer came (also a late one, found by its number): the record is kept as received at once. */
  received(answer: AnsweredQuestion): void {
    this.incoming = answer;
    this.save(answer, 'received');
  }

  /** After a reload: whether the record says this answer was not revealed to the end; then `laid` restarts it. */
  resume(answer: AnsweredQuestion): boolean {
    const record = this.store.load();
    if (record === null || record.revealed || record.questionId !== answer.id) return false;
    this.incoming = answer;
    return true;
  }

  /**
   * The sky has the route of the answer given to `received` (or `resume`): the reveal starts, or is held while
   * a flight or a card is in the way. In the hold a newer answer replaces this one; in the gather, the parting
   * and the approach it waits its turn. Fulfilled at `done` (or when replaced).
   */
  laid(route: RevealRoute): Promise<void> {
    const answer = this.incoming;
    if (answer === null) return Promise.resolve();
    this.incoming = null;
    this.save(answer, 'laid');
    const next = makeRun(answer, route);
    if (this.phase === 'held') {
      this.run?.settle();
      this.begin(next);
    } else if (this.phase === 'gather' || this.phase === 'parting' || this.phase === 'approach') {
      this.queued?.settle();
      this.queued = next;
    } else {
      this.begin(next);
    }
    return next.finished;
  }

  /** No answer: the fog disperses in a second, no star comes (a held answer goes on). */
  failed(): void {
    if (this.phase === 'held' && this.newQuestion) {
      this.newQuestion = false;
      this.fog.disperse();
    } else if (this.phase === 'waiting' || this.phase === 'idle') {
      this.fog.disperse();
      this.disperseLeft = FOG_DISPERSE_SECONDS;
      this.phase = 'dispersing';
    }
    this.showFog();
  }

  /** Jumps to the approach; false when there is nothing to skip (not in the gather or the parting). */
  skip(): boolean {
    if (this.phase !== 'gather' && this.phase !== 'parting') return false;
    this.unveilUpTo(this.route.steps.length);
    this.fog.finish();
    this.options.engine?.finish();
    this.clock = this.timeline.gatherSeconds + this.timeline.spreadSeconds;
    this.enterApproach();
    this.showFog();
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
    this.showFog();
  }

  /** The engine is told when the fog starts to be drawn and when it stops; not every frame. */
  private showFog(): void {
    const shown = this.fog.shown;
    if (shown === this.fogOn) return;
    this.fogOn = shown;
    this.options.engine?.fogShown(shown);
  }

  private get active(): boolean {
    const phase = this.phase;
    return phase === 'held' || phase === 'gather' || phase === 'parting' || phase === 'approach';
  }

  private get route(): RevealRoute {
    return this.run?.route ?? { steps: [], veiled: () => [] };
  }

  private disperse(seconds: number): void {
    this.disperseLeft -= seconds;
    if (this.disperseLeft <= 0) this.phase = 'idle';
  }

  private begin(run: Run): void {
    this.run = run;
    this.newQuestion = false;
    this.phase = 'held';
    this.tryGather();
  }

  private tryGather(): void {
    if (this.newQuestion || this.stage.flying || this.stage.cardOpen) return;
    this.startGather();
  }

  /** The number the constellation of the running answer lies under on the sky. */
  private get constellation(): QuestionId {
    return this.route.questionId ?? this.run?.answer.id ?? 0;
  }

  private startGather(): void {
    const questionId = this.constellation;
    const standing = this.stage.standingAt;
    const veiled = this.route.veiled().filter((id) => id !== standing);
    this.timeline = revealTimeline(this.route.steps.length, this.options);
    const { engine } = this.options;
    // Reduced motion (without the slow debug time) shows the stars whole: no moments, nothing past the 0.5 s.
    const animated = this.options.reduced !== true || this.options.slow === true;
    if (engine !== undefined) {
      const scheduled = { steps: this.route.steps, hidden: veiled, fresh: this.route.fresh ?? [] };
      if (animated) engine.emerge(emergenceOf(scheduled, this.timeline));
      else engine.finish();
    }
    this.lifted = engine !== undefined;
    this.schedule = veiled
      .map((id) => ({ id, step: Math.max(0, this.route.steps.indexOf(id)) }))
      .sort((a, b) => a.step - b.step);
    this.cursor = 0;
    this.clock = 0;
    this.veil.veil(veiled);
    const places = this.stage.lay(questionId);
    // With an engine the veil is lifted once, here: its moments keep the stars out of the fog until the front.
    if (this.lifted) this.veil.lift(veiled, animated);
    // (A plan's veil was set above; with no engine the steps unveil one by one.)
    if (places.length === 0) this.fog.disperse();
    else this.fog.flowTo(places, paceFor(this.timeline.gatherSeconds, this.timeline.stepSeconds));
    this.stage.frameRoute(questionId, this.timeline.gatherSeconds);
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
    const timeUp = this.clock >= timeline.totalSeconds + LANDING_MARGIN_SECONDS;
    if (this.phase === 'approach' && this.clock >= timeline.totalSeconds && (this.landed || timeUp)) {
      this.complete();
    }
  }

  /** The stars the front has passed come out of the veil; the schedule was made once, when the route was laid. */
  private unveilUpTo(front: number): void {
    while (this.cursor < this.schedule.length) {
      const next = this.schedule[this.cursor];
      if (next === undefined || !(front > next.step || front >= this.route.steps.length)) return;
      if (this.lifted) this.veil.settle(next.id);
      else this.veil.unveil(next.id);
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
    this.options.opened?.(this.constellation);
    if (first === this.stage.standingAt) {
      this.stage.lookAt(first, seconds);
      return;
    }
    const flight = this.stage.flyTo(first, { seconds });
    this.flight = flight;
    this.landed = false;
    const land = (): void => {
      if (this.flight === flight) this.landed = true;
    };
    flight.arrived.then(land, land);
    flight.answered.catch(() => undefined);
  }

  /** Done: the record says revealed, unless a newer answer has come and keeps the record; it starts next. */
  private complete(): void {
    this.fog.finish();
    const run = this.run;
    const next = this.queued;
    if (run !== null && next === null && this.incoming === null) this.save(run.answer, 'revealed');
    this.flight = null;
    this.run = null;
    this.queued = null;
    this.phase = 'done';
    run?.settle();
    if (next !== null) this.begin(next);
  }

  private save(answer: AnsweredQuestion, state: 'received' | 'laid' | 'revealed'): void {
    const keep = this.options.keepAnswer === true ? { answer } : {};
    const laid = state === 'laid' ? { laid: true } : {};
    const record: LastAnswer = { questionId: answer.id, revealed: state === 'revealed', ...laid, ...keep };
    this.store.save(record);
  }
}
