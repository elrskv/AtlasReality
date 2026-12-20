// The journey as the stage of the answer reveal (F001 1.4, clarification 27): the narrow view the director
// plays on. The constellation of the answer is laid without the camera, the camera comes to it in the
// director's time, and the transfer to the first star is the journey's own flight, only timed.

import type { FlightTiming, RevealFlight, RevealStage } from '../reveal/answerReveal';
import type { ViewMemory } from '../camera/framing';
import type { Journey } from './journey';
import type { KnowledgeId, QuestionId, SkySnapshot } from '../core/model';
import type { StarStore } from '../sky/stars';
import type { Vec3 } from '../core/vec';

export class JourneyStage implements RevealStage {
  /** The skies offered for laying, by the number of the constellation they carry. */
  private readonly skies = new Map<QuestionId, SkySnapshot>();
  private places: readonly Vec3[] = [];
  private before: ViewMemory | null = null;

  constructor(
    private readonly journey: Journey,
    private readonly store: StarStore,
    /** Something else holds the camera (a links show returning it): the transfer waits for it. */
    private readonly busy: () => boolean = () => false,
  ) {}

  /** The sky read after an answer: it is laid when the director asks for the constellation `questionId`. */
  offer(questionId: QuestionId, sky: SkySnapshot): void {
    this.skies.set(questionId, sky);
  }

  lay(questionId: QuestionId): readonly Vec3[] {
    const sky = this.skies.get(questionId);
    this.skies.delete(questionId);
    this.places = sky === undefined ? [] : this.journey.lay(sky, questionId);
    return this.places;
  }

  frameRoute(_questionId: QuestionId, seconds: number): void {
    if (this.places.length === 0) return;
    // Where the author was when the answer came: a refused transfer goes back there, not to this framing.
    this.before = this.journey.framing.remember();
    this.journey.framing.constellation(this.places, seconds);
  }

  flyTo(id: KnowledgeId, timing: FlightTiming): RevealFlight {
    const view = this.before ?? undefined;
    this.before = null;
    const answered = this.journey.flyTo(id, undefined, view === undefined ? timing : { ...timing, view });
    return { arrived: this.journey.landed(), answered };
  }

  lookAt(id: KnowledgeId, seconds: number): void {
    const star = this.store.get(id);
    if (star !== undefined) this.journey.framing.star(star.position, seconds);
  }

  get flying(): boolean {
    return this.journey.flying || this.busy();
  }

  get cardOpen(): boolean {
    return this.journey.card.value !== null;
  }

  get standingAt(): KnowledgeId | null {
    return this.journey.standingAt.value;
  }
}
