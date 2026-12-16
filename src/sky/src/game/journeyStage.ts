// The journey as the stage of the answer reveal (F001 1.4, clarification 27): the narrow view the director
// plays on. The constellation of the answer is laid without the camera, the camera comes to it in the
// director's time, and the transfer to the first star is the journey's own flight, only timed.

import type { FlightTiming, RevealFlight, RevealStage } from './answerReveal';
import type { Journey } from './journey';
import type { KnowledgeId, QuestionId, SkySnapshot } from './model';
import type { StarStore } from './stars';
import type { Vec3 } from './vec';

export class JourneyStage implements RevealStage {
  /** The skies offered for laying, by the number of the constellation they carry. */
  private readonly skies = new Map<QuestionId, SkySnapshot>();
  private places: readonly Vec3[] = [];

  constructor(
    private readonly journey: Journey,
    private readonly store: StarStore,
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
    if (this.places.length > 0) this.journey.framing.constellation(this.places, seconds);
  }

  flyTo(id: KnowledgeId, timing: FlightTiming): RevealFlight {
    const answered = this.journey.flyTo(id, undefined, timing);
    return { arrived: this.journey.landed(), answered };
  }

  lookAt(id: KnowledgeId, seconds: number): void {
    const star = this.store.get(id);
    if (star !== undefined) this.journey.framing.star(star.position, seconds);
  }

  get flying(): boolean {
    return this.journey.flying;
  }

  get cardOpen(): boolean {
    return this.journey.card.value !== null;
  }

  get standingAt(): KnowledgeId | null {
    return this.journey.standingAt.value;
  }
}
