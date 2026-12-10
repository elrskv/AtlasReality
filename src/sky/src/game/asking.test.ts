import { describe, expect, it } from 'vitest';
import { Asking, type Constellations } from './asking';
import { answered, apiOver, listOf, MemoryPending } from './askingTesting';
import { Bench, land, sky as skyOfTests } from './journeyTesting';
import type { AnsweredQuestion, SkySnapshot } from './model';
import { fail, ok } from './result';
import { emptySky, InstantClock, starInfo } from './testing';

interface Setup {
  readonly asking: Asking;
  readonly pending: MemoryPending;
  readonly laid: { sky: SkySnapshot; id: number }[];
  readonly rows: AnsweredQuestion[];
  readonly clock: InstantClock;
}

/** An asking over a service whose list is `rows`; `ask` writes a row and answers. */
function setup(overrides: Parameters<typeof apiOver>[0] = {}, rows: AnsweredQuestion[] = []): Setup {
  const pending = new MemoryPending();
  const laid: { sky: SkySnapshot; id: number }[] = [];
  const clock = new InstantClock();
  const sky: Constellations = {
    layRoute: (snapshot, id) => {
      laid.push({ sky: snapshot, id });
    },
  };
  const api = apiOver({
    ...listOf(() => rows),
    sky: () => Promise.resolve(ok(skyOfTests)),
    ask: (text) => {
      const row = answered(rows.length + 1, text, 1_000 + rows.length);
      rows.push(row);
      return Promise.resolve(ok(row));
    },
    ...overrides,
  });
  return { asking: new Asking(api, clock, pending, sky), pending, laid, rows, clock };
}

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

  it('notes the question before sending, with the newest time of the list', async () => {
    const rows = [answered(1, 'old', 700)];
    const s = setup({}, rows);
    await s.asking.ask('  new  ');
    expect(s.pending.saved).toEqual([{ kind: 'own', text: 'new', since: 700 }]);
    const first = setup();
    await first.asking.ask('first');
    expect(first.pending.saved[0]?.since).toBeNull();
  });

  it('answers one question at a time', async () => {
    let sent = 0;
    const s = setup({
      ask: (text) => {
        sent += 1;
        return Promise.resolve(ok(answered(1, text, 1)));
      },
    });
    await Promise.all([s.asking.ask('one'), s.asking.ask('two')]);
    expect(sent).toBe(1);
  });

  it('ignores an empty question', async () => {
    const s = setup();
    await s.asking.ask('   ');
    expect(s.asking.busy.value).toBe(false);
    expect(s.pending.saved).toEqual([]);
  });

  it("tells the service's own text when the AI fails, and keeps the field and the draft", async () => {
    const s = setup({
      ask: () => Promise.resolve(fail('service', 'ИИ ответил не по форме', 'ai-bad-answer')),
    });
    s.asking.setDraft('вопрос');
    await s.asking.ask('вопрос');
    expect(s.asking.failure.value).toEqual({ reason: 'service', message: 'ИИ ответил не по форме' });
    expect(s.asking.fieldOpen.value).toBe(true);
    expect(s.asking.draft.value).toBe('вопрос');
    expect(s.asking.busy.value).toBe(false);
    expect(s.pending.held).toBeNull();
    s.asking.dismissFailure();
    expect(s.asking.failure.value).toBeNull();
  });

  it('does not send when the list of questions cannot be read', async () => {
    let sent = false;
    const s = setup({
      questions: () => Promise.resolve(fail('offline', 'нет связи')),
      ask: (text) => {
        sent = true;
        return Promise.resolve(ok(answered(1, text, 1)));
      },
    });
    await s.asking.ask('вопрос');
    expect(sent).toBe(false);
    expect(s.asking.failure.value).toEqual({ reason: 'not-sent' });
  });

  it('finds the answer after the connection was lost while the AI worked', async () => {
    const rows = [answered(1, 'old', 700)];
    const s = setup(
      {
        ask: (text) => {
          rows.push(answered(2, text, 900));
          return Promise.resolve(fail('offline', 'нет связи'));
        },
      },
      rows,
    );
    await s.asking.ask('вопрос');
    expect(s.asking.answer.value?.id).toBe(2);
    expect(s.laid.map((l) => l.id)).toEqual([2]);
  });

  it('says the answer was lost when none comes in four minutes', async () => {
    const s = setup({ ask: () => Promise.resolve(fail('offline', 'нет связи')) });
    await s.asking.ask('вопрос');
    expect(s.asking.failure.value).toEqual({ reason: 'lost' });
    expect(s.pending.held).toBeNull();
    expect(s.asking.fieldOpen.value).toBe(true);
  });

  it('looks for the question a reload interrupted', async () => {
    const rows = [answered(3, 'вопрос', 900)];
    const s = setup({}, rows);
    s.pending.held = { kind: 'own', text: 'вопрос', since: 700 };
    await s.asking.start(skyOfTests);
    expect(s.asking.answer.value?.id).toBe(3);
    expect(s.pending.held).toBeNull();
  });

  it('asks a suggested question of the answer being read', async () => {
    const calls: [number, number][] = [];
    const s = setup({
      askNext: (id, n) => {
        calls.push([id, n]);
        return Promise.resolve(ok(answered(id, 'two  spaced', 2_000)));
      },
    });
    await s.asking.ask('вопрос');
    await s.asking.askNext(2);
    expect(calls).toEqual([[1, 2]]);
    expect(s.pending.saved.at(-1)).toEqual({ kind: 'next', text: 'two  spaced', since: 1_000 });
    expect(s.asking.answer.value?.question).toBe('two  spaced');
  });

  it('brings back the answer being read when its suggested question fails, with the failure over it', async () => {
    const s = setup({ askNext: () => Promise.resolve(fail('service', 'ИИ не успел', 'ai-timeout', 504)) });
    await s.asking.ask('вопрос');
    await s.asking.askNext(2);
    expect(s.asking.answer.value?.id).toBe(1);
    expect(s.asking.failure.value).toEqual({ reason: 'service', message: 'ИИ не успел' });
    expect(s.asking.fieldOpen.value).toBe(false);
    s.asking.closeAnswer();
    expect(s.asking.failure.value).toBeNull();
  });

  it('looks for the answer when the service answered but the answer could not be read', async () => {
    const rows = [answered(1, 'old', 700)];
    const s = setup(
      {
        ask: (text) => {
          rows.push(answered(2, text, 900));
          return Promise.resolve(fail('service', 'не по форме'));
        },
      },
      rows,
    );
    await s.asking.ask('вопрос');
    expect(s.asking.answer.value?.id).toBe(2);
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

  it('keeps the note of the question until the sky is read again after the answer', async () => {
    let heldWhileReading: unknown = 'not read';
    const s: Setup = setup({
      sky: () => {
        heldWhileReading = s.pending.held;
        return Promise.resolve(ok(skyOfTests));
      },
    });
    await s.asking.ask('вопрос');
    expect(heldWhileReading).toEqual({ kind: 'own', text: 'вопрос', since: null });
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
    const s = setup({ ask: () => Promise.resolve(fail('service', 'нет', 'ai-bad-answer')) });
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
