// Answers the service did not keep (BUG-017, criterion 11). On a dry run the service answers but writes
// nothing, so the sky it gives after the answer has no constellation for it. The sky draws such an answer
// from its own route, and keeps it as long as the page lives: a later answer's sky has it too. A star the
// author's sky lacks is asked for (its kind, areas and generality); a knowledge the service does not know
// (created by the answer and rolled back with it) is a plain star of the answer's name.

import type { AnsweredQuestion, ConstellationInfo, KnowledgeId, SkySnapshot, StarInfo } from './model';
import type { AtlasApi } from './ports';

/** A star of the answer's name only: nothing more is known of it. */
const plainStar = (id: KnowledgeId, name: string): StarInfo => ({
  id,
  name,
  kind: null,
  largeArea: null,
  generality: 0,
  visited: false,
});

export class UnsavedRoutes {
  private readonly routes: ConstellationInfo[] = [];
  private readonly stars = new Map<KnowledgeId, StarInfo>();

  constructor(private readonly api: AtlasApi) {}

  /** The service's `sky` with every unkept answer of this page on it, `answer` among them if it is not kept. */
  async onto(sky: SkySnapshot, answer: AnsweredQuestion): Promise<SkySnapshot> {
    const kept = (id: number): boolean => sky.constellations.some((c) => c.questionId === id);
    if (!kept(answer.id) && !this.routes.some((c) => c.questionId === answer.id))
      await this.remember(sky, answer);
    const onSky = new Set(sky.stars.map((star) => star.id));
    return {
      ...sky,
      constellations: [...sky.constellations, ...this.routes.filter((c) => !kept(c.questionId))],
      stars: [...sky.stars, ...[...this.stars.values()].filter((star) => !onSky.has(star.id))],
    };
  }

  private async remember(sky: SkySnapshot, answer: AnsweredQuestion): Promise<void> {
    this.routes.push({
      questionId: answer.id,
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
  }
}
