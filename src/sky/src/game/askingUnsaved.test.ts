// BUG-017 (criterion 11): an answer the service did not keep (a dry run) is still drawn. Its constellation
// is built from the answer's own route, never from anything saved: the sky read after it does not have it.

import { describe, expect, it } from 'vitest';
import { answered, setup } from './askingTesting';
import type { AnsweredQuestion, KnowledgeId, SkySnapshot } from './model';
import { fail, ok } from './result';
import { emptySky, knowledgeView, starInfo } from './testing';

/** A dry answer: id 900, a route over a star on the sky (1), a known one off it (2) and a created one (77). */
const dryAnswer: AnsweredQuestion = {
  ...answered(900, 'Отчего бывают приливы?', 1_000),
  route: [
    { knowledge: 1, name: 'star 1', why: 'on the sky' },
    { knowledge: 2, name: 'star 2', why: 'known, not on the sky' },
    { knowledge: 77, name: 'Приливное трение', why: 'created and rolled back' },
  ],
};

/** The author's sky as the service keeps it: one old constellation, nothing of the dry answer. */
const kept: SkySnapshot = {
  constellations: [{ questionId: 5, question: 'old', steps: [1] }],
  stars: [starInfo(1, 1, true)],
  standingAt: 1,
};

const knowledgeOf = (id: KnowledgeId) =>
  Promise.resolve(id === 77 ? fail<never>('service', 'not found', 'not-found', 404) : ok(knowledgeView(id)));

const answeredDry = (sky: SkySnapshot = kept) =>
  setup({
    ask: () => Promise.resolve(ok(dryAnswer)),
    sky: () => Promise.resolve(ok(sky)),
    knowledge: knowledgeOf,
  });

describe('An answer the service did not keep (BUG-017)', () => {
  it('lays its constellation from the route, beside the kept ones', async () => {
    const s = answeredDry();
    await s.asking.ask('Отчего бывают приливы?');
    const laid = s.laid.at(-1);
    expect(laid?.id).toBe(900);
    expect(laid?.sky.constellations).toEqual([
      ...kept.constellations,
      { questionId: 900, question: 'Отчего бывают приливы?', steps: [1, 2, 77] },
    ]);
  });

  it('keeps the stars the sky has, asks the service for a known one, and draws a created one by its name', async () => {
    const s = answeredDry();
    await s.asking.ask('Отчего бывают приливы?');
    const stars = s.laid.at(-1)?.sky.stars ?? [];
    expect(stars).toEqual([
      starInfo(1, 1, true),
      { ...knowledgeView(2).star, visited: false },
      { id: 77, name: 'Приливное трение', kind: null, largeArea: null, generality: 0, visited: false },
    ]);
    expect(s.laid.at(-1)?.sky.standingAt).toBe(1);
  });

  it('keeps it on the sky when the next answer is laid, as long as the page lives', async () => {
    const second: AnsweredQuestion = {
      ...answered(901, 'А на Марсе?', 2_000),
      route: [{ knowledge: 2, name: 'star 2', why: 'again' }],
    };
    const answers = [dryAnswer, second];
    const s = setup({
      ask: () => Promise.resolve(ok(answers.shift() ?? second)),
      sky: () => Promise.resolve(ok(kept)),
      knowledge: knowledgeOf,
    });
    await s.asking.ask('Отчего бывают приливы?');
    s.asking.closeAnswer();
    await s.asking.ask('А на Марсе?');
    const sky = s.laid.at(-1)?.sky;
    expect(sky?.constellations.map((c) => c.questionId)).toEqual([5, 900, 901]);
    // Each star once, though both routes pass star 2.
    expect(sky?.stars.map((star) => star.id)).toEqual([1, 2, 77]);
  });

  it('takes the kept constellation, not the route, when the service has it', async () => {
    const withIt: SkySnapshot = {
      ...kept,
      constellations: [
        ...kept.constellations,
        { questionId: 900, question: 'Отчего бывают приливы?', steps: [1] },
      ],
    };
    const s = answeredDry(withIt);
    await s.asking.ask('Отчего бывают приливы?');
    expect(s.laid.at(-1)?.sky).toEqual(withIt);
  });

  it('draws it on an empty sky too', async () => {
    const s = answeredDry(emptySky);
    await s.asking.ask('Отчего бывают приливы?');
    expect(s.laid.at(-1)?.sky.constellations.map((c) => c.questionId)).toEqual([900]);
  });
});
