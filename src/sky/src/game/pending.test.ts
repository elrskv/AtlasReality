import { describe, expect, it } from 'vitest';
import { answered, apiOver, listOf } from './askingTesting';
import type { AnsweredQuestion } from './model';
import {
  cleanQuestion,
  findAnswer,
  SEARCH_EVERY_MS,
  SEARCH_FOR_MS,
  SEARCH_PAGE_SIZE,
  type PendingQuestion,
} from './pending';
import { InstantClock } from './testing';

const own = (text: string, since: number | null): PendingQuestion => ({ kind: 'own', text, since });
const next = (text: string, since: number | null): PendingQuestion => ({ kind: 'next', text, since });

describe('cleanQuestion', () => {
  it('turns control characters into spaces, collapses them and trims', () => {
    expect(cleanQuestion('  Почему \t небо\n\n голубое \u0007 ')).toBe('Почему небо голубое');
  });

  it('cuts to 1 000 characters without splitting a surrogate pair', () => {
    expect(cleanQuestion('a'.repeat(1_200))).toHaveLength(1_000);
    expect(cleanQuestion(`${'a'.repeat(999)}😀`)).toBe('a'.repeat(999));
    expect(cleanQuestion(`${'a'.repeat(998)}😀`)).toHaveLength(1_000);
  });
});

describe('findAnswer', () => {
  it('finds the answer on the first look and reads it by number', async () => {
    const rows = [answered(5, 'Что такое свет?', 200)];
    const clock = new InstantClock();
    const found = await findAnswer(apiOver(listOf(() => rows)), clock, own('Что такое свет?', 100));
    expect(found).toEqual({ ok: true, value: rows[0] });
    expect(clock.waits).toEqual([]);
  });

  it('does not take an old question of the same text, and looks again every 3 seconds', async () => {
    const rows: AnsweredQuestion[] = [answered(1, 'Что такое свет?', 50)];
    const clock = new InstantClock();
    let reads = 0;
    const api = apiOver({
      ...listOf(() => rows),
      questions: (page, size) => {
        reads += 1;
        // The new answer is written while the sky waits.
        if (reads === 3) rows.push(answered(2, 'Что такое свет?', 200));
        return listOf(() => rows).questions?.(page, size) ?? Promise.reject(new Error('no list'));
      },
    });
    const found = await findAnswer(api, clock, own('Что такое свет?', 100));
    expect(found?.ok === true && found.value.id).toBe(2);
    expect(clock.waits).toEqual([SEARCH_EVERY_MS, SEARCH_EVERY_MS]);
  });

  it('finds a continuation written into an older row after a newer question', async () => {
    const rows = [
      answered(1, 'old', 90),
      answered(9, 'another question', 150),
      // The suggestion row has a small number but is answered last: its time is set at the answer.
      answered(2, 'Q — глубже?', 160),
    ];
    const found = await findAnswer(apiOver(listOf(() => rows)), new InstantClock(), next('Q — глубже?', 100));
    expect(found?.ok === true && found.value.id).toBe(2);
  });

  it('pages through the list while rows are newer than the mark', async () => {
    const crowd = Array.from({ length: SEARCH_PAGE_SIZE + 20 }, (_, i) =>
      answered(100 + i, `q${String(i)}`, 1_000 + i),
    );
    const rows = [...crowd, answered(7, 'Что такое свет?', 500), answered(1, 'older', 90)];
    const reads: number[] = [];
    const found = await findAnswer(
      apiOver(listOf(() => rows, reads)),
      new InstantClock(),
      own('Что такое свет?', 100),
    );
    expect(found?.ok === true && found.value.id).toBe(7);
    expect(reads).toEqual([1, 2]);
  });

  it('stops paging at the first row not newer than the mark', async () => {
    // More rows than a page, every one older than the mark: reading on would reach page 2.
    const rows = Array.from({ length: SEARCH_PAGE_SIZE + 20 }, (_, i) =>
      answered(i + 1, `q${String(i)}`, 90 - i),
    );
    const reads: number[] = [];
    const clock = new InstantClock();
    const found = await findAnswer(apiOver(listOf(() => rows, reads)), clock, own('absent', 100));
    expect(found).toBeNull();
    // One page per look: the rows after the mark are not read further.
    expect(reads.length).toBeGreaterThan(1);
    expect(new Set(reads)).toEqual(new Set([1]));
  });

  it('compares an own question after cleaning, as the service stores it', async () => {
    const rows = [answered(4, 'Почему небо голубое?', 300)];
    const found = await findAnswer(
      apiOver(listOf(() => rows)),
      new InstantClock(),
      own('  Почему   небо\tголубое? ', 100),
    );
    expect(found?.ok === true && found.value.id).toBe(4);
  });

  it('compares a continuation by the raw suggestion, double space and all', async () => {
    const raw = 'Q —  шире?';
    const stored = [answered(4, raw, 300)];
    const hit = await findAnswer(apiOver(listOf(() => stored)), new InstantClock(), next(raw, 100));
    expect(hit?.ok === true && hit.value.id).toBe(4);
    // A row with the spaces collapsed is another question to a continuation.
    const cleaned = [answered(5, 'Q — шире?', 300)];
    const clock = new InstantClock();
    expect(await findAnswer(apiOver(listOf(() => cleaned)), clock, next(raw, 100))).toBeNull();
  });

  it('takes any row of the same text when the list was empty before asking', async () => {
    const rows = [answered(1, 'Первый вопрос', 1)];
    const found = await findAnswer(
      apiOver(listOf(() => rows)),
      new InstantClock(),
      own('Первый вопрос', null),
    );
    expect(found?.ok === true && found.value.id).toBe(1);
  });

  it('gives up after four minutes', async () => {
    const clock = new InstantClock();
    expect(await findAnswer(apiOver(listOf(() => [])), clock, own('нет', 1))).toBeNull();
    expect(clock.time).toBeGreaterThanOrEqual(SEARCH_FOR_MS);
    expect(clock.time).toBeLessThan(SEARCH_FOR_MS + SEARCH_EVERY_MS);
  });

  it('keeps looking when the list cannot be read', async () => {
    const clock = new InstantClock();
    const rows = [answered(2, 'x', 200)];
    let reads = 0;
    const api = apiOver({
      ...listOf(() => rows),
      questions: (page, size) => {
        reads += 1;
        if (reads === 1) {
          return Promise.resolve({
            ok: false as const,
            error: { kind: 'offline' as const, message: 'нет', code: null },
          });
        }
        return listOf(() => rows).questions?.(page, size) ?? Promise.reject(new Error('no list'));
      },
    });
    const found = await findAnswer(api, clock, own('x', 100));
    expect(found?.ok === true && found.value.id).toBe(2);
    expect(clock.waits).toEqual([SEARCH_EVERY_MS]);
  });
});
