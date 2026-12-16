import { describe, expect, it } from 'vitest';
import { answered, apiOver, numberOfSend, setup } from './askingTesting';
import { Bench, land, sky as skyOfTests } from './journeyTesting';
import type { SkySnapshot } from './model';
import { fail, ok } from './result';
import { emptySky, starInfo } from './testing';

describe('Asking', () => {
  it('opens the field at once on an empty sky, not on a sky with questions', async () => {
    const empty = setup();
    await empty.asking.start(emptySky);
    expect(empty.asking.fieldOpen.value).toBe(true);
    const full = setup();
    await full.asking.start(skyOfTests);
    expect(full.asking.fieldOpen.value).toBe(false);
  });

  it('asks: busy meanwhile, then the answer, the route on the sky and the field closed', async () => {
    const s = setup();
    s.asking.openField();
    s.asking.setDraft('Что такое свет?');
    const asked = s.asking.ask('Что такое свет?');
    expect(s.asking.busy.value).toBe(true);
    await asked;
    expect(s.asking.busy.value).toBe(false);
    expect(s.asking.answer.value?.question).toBe('Что такое свет?');
    expect(s.laid.map((l) => l.id)).toEqual([1]);
    expect(s.asking.fieldOpen.value).toBe(false);
    expect(s.asking.draft.value).toBe('');
    expect(s.pending.held).toBeNull();
  });

  it('notes the send with its number before sending, and sends the text trimmed', async () => {
    const s = setup();
    await s.asking.ask('  new  ');
    expect(s.pending.saved).toHaveLength(1);
    expect(s.pending.saved[0]).toMatchObject({
      number: numberOfSend(1),
      sent: { kind: 'own', text: 'new' },
      sentAt: 0,
    });
    expect(s.service.sent).toEqual([numberOfSend(1)]);
  });

  it('gives every send a number of its own, also to the same text asked twice', async () => {
    const s = setup();
    await s.asking.ask('same');
    await s.asking.ask('same');
    expect(s.service.sent).toEqual([numberOfSend(1), numberOfSend(2)]);
    expect(s.service.aiCalls).toBe(2);
    expect(s.laid.map((l) => l.id)).toEqual([1, 2]);
  });

  it('answers one question at a time', async () => {
    const s = setup();
    await Promise.all([s.asking.ask('one'), s.asking.ask('two')]);
    expect(s.service.sent).toHaveLength(1);
  });

  it('ignores an empty question', async () => {
    const s = setup();
    await s.asking.ask('   ');
    expect(s.asking.busy.value).toBe(false);
    expect(s.pending.saved).toEqual([]);
  });

  it('asks a suggested question of the answer being read, with a number of its own', async () => {
    const calls: [number, number, string][] = [];
    const s = setup({
      askNext: (id, n, number) => {
        calls.push([id, n, number]);
        return Promise.resolve(ok(answered(id, 'two  spaced', 2_000)));
      },
    });
    await s.asking.ask('вопрос');
    await s.asking.askNext(2);
    expect(calls).toEqual([[1, 2, numberOfSend(2)]]);
    expect(s.pending.saved.at(-1)).toMatchObject({
      number: numberOfSend(2),
      sent: { kind: 'next', from: 1, n: 2 },
    });
    expect(s.asking.answer.value?.question).toBe('two  spaced');
  });

  it('has nothing to continue when no answer is open or the old question has no suggestions', async () => {
    const s = setup({ ask: (text) => Promise.resolve(ok(answered(1, text, 1, []))) });
    await s.asking.askNext(1);
    expect(s.pending.saved).toEqual([]);
    await s.asking.ask('вопрос');
    await s.asking.askNext(3);
    expect(s.pending.saved).toHaveLength(1);
    s.asking.closeAnswer();
    expect(s.asking.answer.value).toBeNull();
  });

  it('forgets the number of the send when the answer comes, before the sky is read (plan item 3)', async () => {
    let heldWhileReading: unknown = 'not read';
    const s = setup({
      sky: () => {
        heldWhileReading = s.pending.held;
        return Promise.resolve(ok(skyOfTests));
      },
    });
    await s.asking.ask('вопрос');
    // The record of the answer carries a reload from here on, not the note of the send.
    expect(heldWhileReading).toBeNull();
    expect(s.pending.held).toBeNull();
  });

  it('shows the answer even if the sky cannot be read again', async () => {
    const s = setup({ sky: () => Promise.resolve(fail('offline', 'нет связи')) });
    await s.asking.ask('вопрос');
    expect(s.asking.answer.value?.id).toBe(1);
    expect(s.laid).toEqual([]);
  });

  it('opens and closes the field by hand', () => {
    const s = setup();
    s.asking.openField();
    expect(s.asking.fieldOpen.value).toBe(true);
    s.asking.closeField();
    expect(s.asking.fieldOpen.value).toBe(false);
  });

  it('forgets the failure when the field is closed, and keeps the draft', async () => {
    const s = setup({
      ask: () => Promise.resolve(fail('service', 'нет', 'ai-bad-answer', 502)),
    });
    s.asking.setDraft('вопрос');
    await s.asking.ask('вопрос');
    expect(s.asking.failure.value).not.toBeNull();
    s.asking.closeField();
    expect(s.asking.failure.value).toBeNull();
    s.asking.openField();
    expect(s.asking.failure.value).toBeNull();
    expect(s.asking.draft.value).toBe('вопрос');
  });
});

describe('the answer on the sky', () => {
  const answeredSky = (...questions: number[]): SkySnapshot => ({
    constellations: questions.map((q) => ({
      questionId: q,
      question: `q${String(q)}`,
      steps: [q * 10, q * 10 + 1],
    })),
    stars: questions.flatMap((q) => [starInfo(q * 10), starInfo(q * 10 + 1)]),
    standingAt: null,
  });

  it('lays the new constellation, keeps the old stars where they were and brings the camera', () => {
    const bench = new Bench();
    const journey = bench.make(apiOver({}));
    journey.enter(answeredSky(1));
    const before = bench.stars.get(10)?.position;
    journey.layRoute(answeredSky(1, 2), 2);
    expect(bench.stars.get(10)?.position).toEqual(before);
    expect(bench.stars.get(20)).toBeDefined();
    expect(bench.stars.get(21)).toBeDefined();
    expect(journey.constellations.value.map((c) => c.questionId)).toEqual([1, 2]);
    land(journey);
    const goal = bench.stars.get(20)?.position ?? [0, 0, 0];
    expect(Math.hypot(...bench.camera.lookingAt().map((v, i) => v - (goal[i] ?? 0)))).toBeLessThan(200);
  });

  it('makes two constellations of the same question asked twice', () => {
    const bench = new Bench();
    const journey = bench.make(apiOver({}));
    journey.enter(answeredSky(1));
    const twice: SkySnapshot = {
      constellations: [
        { questionId: 1, question: 'same', steps: [10, 11] },
        { questionId: 2, question: 'same', steps: [20, 21] },
      ],
      stars: [starInfo(10), starInfo(11), starInfo(20), starInfo(21)],
      standingAt: null,
    };
    journey.layRoute(twice, 2);
    expect(journey.constellations.value.filter((c) => c.question === 'same')).toHaveLength(2);
  });
});
