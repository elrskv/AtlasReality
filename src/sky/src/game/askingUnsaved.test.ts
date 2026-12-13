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
  it('lays its constellation from the route, beside the kept ones, under a number of the page', async () => {
    const s = answeredDry();
    await s.asking.ask('Отчего бывают приливы?');
    const laid = s.laid.at(-1);
    const own = laid?.sky.constellations.at(-1);
    expect(laid?.sky.constellations.slice(0, -1)).toEqual(kept.constellations);
    expect(own).toMatchObject({ question: 'Отчего бывают приливы?', steps: [1, 2, 77] });
    // The service's number of an answer it did not keep may come again: the page numbers it itself.
    expect(own?.questionId).not.toBe(900);
    expect(laid?.id).toBe(own?.questionId);
  });

  it('draws two answers the service gave the same number (a dry next question asked twice)', async () => {
    const again: AnsweredQuestion = {
      ...dryAnswer,
      question: 'И ещё раз?',
      route: [{ knowledge: 2, name: 'star 2', why: 'again' }],
    };
    const answers = [dryAnswer, again];
    const s = setup({
      ask: () => Promise.resolve(ok(answers.shift() ?? again)),
      sky: () => Promise.resolve(ok(kept)),
      knowledge: knowledgeOf,
    });
    await s.asking.ask('Отчего бывают приливы?');
    s.asking.closeAnswer();
    await s.asking.ask('И ещё раз?');
    const drawn = s.laid.at(-1)?.sky.constellations.slice(1) ?? [];
    expect(drawn.map((c) => c.question)).toEqual(['Отчего бывают приливы?', 'И ещё раз?']);
    expect(new Set(drawn.map((c) => c.questionId)).size).toBe(2);
    expect(s.laid.at(-1)?.id).toBe(drawn[1]?.questionId);
  });

  it('asks a suggested question of such an answer as a question of its own, kept so before it is sent', async () => {
    const nextCalls: number[] = [];
    const s = setup({
      ask: (text) => Promise.resolve(ok({ ...dryAnswer, question: text })),
      askNext: (id) => {
        nextCalls.push(id);
        return Promise.resolve(fail<never>('service', 'not found', 'not-found', 404));
      },
      sky: () => Promise.resolve(ok(kept)),
      knowledge: knowledgeOf,
    });
    await s.asking.ask('Отчего бывают приливы?');
    await s.asking.askNext(1);
    expect(nextCalls).toEqual([]);
    expect(s.pending.saved.at(-1)?.sent).toEqual({ kind: 'own', text: dryAnswer.next[0] });
    expect(s.asking.answer.value?.question).toBe(dryAnswer.next[0]);
  });

  it('reads the sky again before a suggested question when it could not be read after the answer', async () => {
    const skies = [fail<never>('offline', 'нет связи'), ok(kept)];
    const nextCalls: number[] = [];
    const s = setup({
      ask: (text) => Promise.resolve(ok({ ...dryAnswer, question: text })),
      askNext: (id) => {
        nextCalls.push(id);
        return Promise.resolve(fail<never>('service', 'not found', 'not-found', 404));
      },
      sky: () => Promise.resolve(skies.shift() ?? ok(kept)),
      knowledge: knowledgeOf,
    });
    await s.asking.ask('Отчего бывают приливы?');
    expect(s.laid).toHaveLength(0);
    await s.asking.askNext(1);
    expect(nextCalls).toEqual([]);
    expect(s.pending.saved.at(-1)?.sent).toEqual({ kind: 'own', text: dryAnswer.next[0] });
    // The answer is laid once the sky is read, under a number of the page.
    expect(s.laid[0]?.sky.constellations.at(-1)?.steps).toEqual([1, 2, 77]);
  });

  it('sends no suggested question while whether its answer was kept cannot be told', async () => {
    const nextCalls: number[] = [];
    const s = setup({
      ask: () => Promise.resolve(ok(dryAnswer)),
      askNext: (id) => {
        nextCalls.push(id);
        return Promise.resolve(ok(dryAnswer));
      },
      sky: () => Promise.resolve(fail<never>('offline', 'нет связи')),
      knowledge: knowledgeOf,
    });
    await s.asking.ask('Отчего бывают приливы?');
    const sends = s.pending.saved.length;
    await s.asking.askNext(1);
    expect(nextCalls).toEqual([]);
    expect(s.pending.saved).toHaveLength(sends);
    expect(s.asking.failure.value).toEqual({ reason: 'service', message: 'нет связи' });
    // The answer stays to be read and asked from again.
    expect(s.asking.answer.value).toBe(dryAnswer);
    expect(s.asking.busy.value).toBe(false);
  });

  it('asks a suggested question of a kept answer as the service’s next question', async () => {
    const withIt: SkySnapshot = {
      ...kept,
      constellations: [...kept.constellations, { questionId: 900, question: 'q', steps: [1] }],
    };
    const nextCalls: number[] = [];
    const s = setup({
      ask: () => Promise.resolve(ok(dryAnswer)),
      askNext: (id) => {
        nextCalls.push(id);
        return Promise.resolve(ok(dryAnswer));
      },
      sky: () => Promise.resolve(ok(withIt)),
      knowledge: knowledgeOf,
    });
    await s.asking.ask('Отчего бывают приливы?');
    await s.asking.askNext(2);
    expect(nextCalls).toEqual([900]);
    expect(s.pending.saved.at(-1)?.sent).toEqual({ kind: 'next', from: 900, n: 2 });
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
    expect(sky?.constellations.map((c) => c.question)).toEqual([
      'old',
      'Отчего бывают приливы?',
      'А на Марсе?',
    ]);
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
    expect(s.laid.at(-1)?.sky.constellations.map((c) => c.question)).toEqual(['Отчего бывают приливы?']);
  });
});
