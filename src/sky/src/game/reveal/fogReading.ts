// What `atlasFog()` tells under `?debug` (spec F001 1.4, «Туман ответа»): the state of the fog and of the reveal
// in numbers, for the tester and for judging the fog against the shots. Pure: the parts are read, not changed.

import type { FogState, FogView } from './answerFog';
import type { RevealPhase } from './answerReveal';
import type { KnowledgeId, QuestionId } from '../core/model';

/** What the page tells of the fog now. */
export interface FogReading {
  /** `none`, `waiting`, `revealing` or `done`. */
  readonly state: FogState;
  /** The centre of the first part of the fog. */
  readonly centre: readonly [number, number, number];
  /** Its radius, world units. */
  readonly radius: number;
  /** Its density at the centre, 0-1. */
  readonly density: number;
  /** Share 0-1 of the reveal gone. */
  readonly share: number;
  /** The stars still hidden from the sky. */
  readonly veiled: readonly KnowledgeId[];
  /** The director's phase. */
  readonly phase: RevealPhase;
  /** The question whose answer is shown or held; `null` before any. */
  readonly question: QuestionId | null;
}

/** What the reading takes of the game. */
export interface FogSources {
  readonly fog: { readonly state: FogState; readonly view: FogView };
  readonly reveal: {
    readonly phase: RevealPhase;
    readonly progress: number;
    readonly question: QuestionId | null;
  };
  readonly stars: { veiledIds(): readonly KnowledgeId[] };
}

export function fogReading({ fog, reveal, stars }: FogSources): FogReading {
  const { centres, radii, densities } = fog.view;
  return {
    state: fog.state,
    centre: [centres[0] ?? 0, centres[1] ?? 0, centres[2] ?? 0],
    radius: radii[0] ?? 0,
    density: densities[0] ?? 0,
    share: reveal.progress,
    veiled: stars.veiledIds(),
    phase: reveal.phase,
    question: reveal.question,
  };
}
