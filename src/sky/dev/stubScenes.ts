// Scenes of the stand-in service for checking the sky by hand (F001 1.4, task T73; clarifications 20, 27).
//
// A SCENE OF A ROUTE: type the trigger below into the question window (anywhere in the text) and the answer
// gets the route of the scene instead of the drawn one. The stars of the first sky: visited are 24, 1, 9,
// 15 and 18 (the first two steps of each made-up question); the earlier constellations hold 24, 1, 3, 6, 4,
// 5 / 1, 9, 10, 14, 12, 13, 31, 32 / 15, 18, 16, 27, 17, 19.
//
//   «сцена-12»      a route of 12 steps (1, 2, 23, 21, 22, 24, 25, 4, 26, 5, 3, 6)
//   «сцена-посещена» a route through a visited star: 8, 18 (visited), 20, 19
//   «сцена-прежнее» a route through a star of an earlier constellation: 21, 3 (question 1), 23, 14
//                   (question 2), 22
//   «сцена-общая-1» and «сцена-общая-2»: ask both, in this order; A-B-C and A-B-D with A = 21, B = 23,
//                   C = 22, D = 2, so the step 21-23 sits on two routes (BUG-018, clarification 20)
//
// A DELAY OF THE ANSWER: the page address says how long a question «thinks», as `?empty` says which sky it
// is: `…/?delay=0`, `?delay=3`, `?delay=15` (seconds), `?delay=error` (3 s, then the AI fails, 502) and
// `?delay=error15` (15 s, then it fails). Without it the wait is the stand-in's usual 2.5 s. The text
// «ошибка» in a question still makes the AI fail at once after the wait.

export interface Scene {
  /** What to type into the question window. */
  readonly trigger: string;
  readonly route: readonly number[];
}

export const SCENES: readonly Scene[] = [
  { trigger: 'сцена-12', route: [1, 2, 23, 21, 22, 24, 25, 4, 26, 5, 3, 6] },
  { trigger: 'сцена-посещена', route: [8, 18, 20, 19] },
  { trigger: 'сцена-прежнее', route: [21, 3, 23, 14, 22] },
  { trigger: 'сцена-общая-1', route: [21, 23, 22] },
  { trigger: 'сцена-общая-2', route: [21, 23, 2] },
];

/** The route a question asks for by a trigger, or `undefined` when it asks for none. */
export function sceneRoute(question: string): readonly number[] | undefined {
  const text = question.toLowerCase();
  return SCENES.find((scene) => text.includes(scene.trigger))?.route;
}

/** How long a question waits, and whether the AI then fails. */
export interface AiWait {
  readonly ms: number;
  readonly fails: boolean;
}

const USUAL_MS = 2_500;
const SECOND = 1_000;

/** The wait the page address asks for (`delay` parameter), or the usual one. */
export function aiWait(page: URLSearchParams): AiWait {
  return WAITS.get(page.get('delay') ?? '') ?? { ms: USUAL_MS, fails: false };
}

const WAITS: ReadonlyMap<string, AiWait> = new Map([
  ['0', { ms: 0, fails: false }],
  ['3', { ms: 3 * SECOND, fails: false }],
  ['15', { ms: 15 * SECOND, fails: false }],
  ['error', { ms: 3 * SECOND, fails: true }],
  ['error15', { ms: 15 * SECOND, fails: true }],
]);
