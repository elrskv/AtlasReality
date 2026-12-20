// Answers the service did not keep (BUG-017, criterion 11). On a dry run the service answers but writes
// nothing, so the sky it gives after the answer has no constellation for it. The sky draws such an answer
// from its own route, and keeps it as long as the page lives: a later answer's sky has it too. A star the
// author's sky lacks is asked for (its kind, areas and generality); a knowledge the service does not know
// (created by the answer and rolled back with it) is a plain star of the answer's name.
//
// The service's number of such an answer means nothing after it: a dry next question of a kept answer
// reuses the number of the suggestion it answers, so two answers may come with one number. Each unkept
// answer is laid under a number of the page instead, far above any the service gives.

import type {
  AnsweredQuestion,
  ConstellationInfo,
  KnowledgeId,
  QuestionId,
  SkySnapshot,
  StarInfo,
} from '../core/model';
import type { AtlasApi } from '../core/ports';

/** The page numbers its unkept constellations from here: 2⁴⁰, beyond the service's numbers. */
const PAGE_NUMBERS_FROM = 2 ** 40;

/** A star of the answer's name only: nothing more is known of it. */
const plainStar = (id: KnowledgeId, name: string): StarInfo => ({
  id,
  name,
  kind: null,
  largeArea: null,
  generality: 0,
  visited: false,
});

/** The sky with the answer on it, and the number its constellation is laid under. */
export interface Laid {
  readonly sky: SkySnapshot;
  readonly questionId: QuestionId;
}

export class UnsavedRoutes {
  private readonly routes: ConstellationInfo[] = [];
  private readonly stars = new Map<KnowledgeId, StarInfo>();
  private readonly unkept = new WeakSet<AnsweredQuestion>();

  constructor(private readonly api: AtlasApi) {}

  /** Whether `answer` was laid as an answer the service did not keep. */
  holds(answer: AnsweredQuestion): boolean {
    return this.unkept.has(answer);
  }

  /** The service's `sky` with every unkept answer of this page on it, `answer` among them if it is not kept. */
  async onto(sky: SkySnapshot, answer: AnsweredQuestion): Promise<Laid> {
    const kept = sky.constellations.some((c) => c.questionId === answer.id);
    const questionId = kept ? answer.id : await this.remember(sky, answer);
    const onSky = new Set(sky.stars.map((star) => star.id));
    return {
      sky: {
        ...sky,
        constellations: [...sky.constellations, ...this.routes],
        stars: [...sky.stars, ...[...this.stars.values()].filter((star) => !onSky.has(star.id))],
      },
      questionId,
    };
  }

  private async remember(sky: SkySnapshot, answer: AnsweredQuestion): Promise<QuestionId> {
    const questionId = PAGE_NUMBERS_FROM + this.routes.length;
    this.unkept.add(answer);
    this.routes.push({
      questionId,
      question: answer.question,
      steps: answer.route.map((step) => step.knowledge),
    });
    const onSky = new Set(sky.stars.map((star) => star.id));
    const missing = answer.route.filter(
      (step, i, route) =>
        !onSky.has(step.knowledge) &&
        !this.stars.has(step.knowledge) &&
        route.findIndex((other) => other.knowledge === step.knowledge) === i,
    );
    const found = await Promise.all(
      missing.map(async (step): Promise<StarInfo> => {
        const view = await this.api.knowledge(step.knowledge);
        return view.ok ? { ...view.value.star, visited: false } : plainStar(step.knowledge, step.name);
      }),
    );
    for (const star of found) this.stars.set(star.id, star);
    return questionId;
  }
}
