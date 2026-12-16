import { describe, expect, it } from 'vitest';
import { EmergenceBook, NO_EMERGE, STAR_EMERGE_SECONDS, THREAD_EMERGE_SECONDS } from './emergence';

describe('EmergenceBook', () => {
  it('knows no moment before anything is laid', () => {
    const book = new EmergenceBook();
    expect(book.starAt(1)).toBe(NO_EMERGE);
    expect(book.threadAt(1, 2)).toBe(NO_EMERGE);
    expect(book.pending).toBe(false);
  });

  it('lays the moments from the sky clock of the moment of laying', () => {
    const book = new EmergenceBook();
    book.advance(10);
    book.schedule({
      stars: [{ id: 5, after: 0.5 }],
      threads: [{ from: 5, to: 6, after: 1 }],
    });
    expect(book.starAt(5)).toBe(10.5);
    expect(book.threadAt(5, 6)).toBe(11);
    expect(book.starAt(6)).toBe(NO_EMERGE);
  });

  it('takes a thread by its two ends, whichever way round', () => {
    const book = new EmergenceBook();
    book.schedule({ stars: [], threads: [{ from: 9, to: 4, after: 2 }] });
    expect(book.threadAt(4, 9)).toBe(2);
    expect(book.threadAt(9, 4)).toBe(2);
  });

  it('never lays a moment before now', () => {
    const book = new EmergenceBook();
    book.advance(3);
    book.schedule({ stars: [{ id: 1, after: -2 }], threads: [] });
    expect(book.starAt(1)).toBe(3);
  });

  it('moves the revision at the laying and at the end, not at the steps between', () => {
    const book = new EmergenceBook();
    const laid = book.revision;
    book.schedule({
      stars: [
        { id: 1, after: 0 },
        { id: 2, after: 1 },
      ],
      threads: [],
    });
    const afterLaying = book.revision;
    expect(afterLaying).toBeGreaterThan(laid);
    for (let i = 0; i < 10; i++) book.advance(0.1);
    expect(book.revision).toBe(afterLaying);
    expect(book.pending).toBe(true);
    book.advance(1 + STAR_EMERGE_SECONDS);
    expect(book.pending).toBe(false);
    expect(book.revision).toBeGreaterThan(afterLaying);
    expect(book.starAt(2)).toBe(NO_EMERGE);
  });

  it('ends after the last thread is whole, when it outlasts the stars', () => {
    const book = new EmergenceBook();
    book.schedule({ stars: [{ id: 1, after: 0 }], threads: [{ from: 1, to: 2, after: 1 }] });
    book.advance(1 + THREAD_EMERGE_SECONDS - 0.01);
    expect(book.pending).toBe(true);
    book.advance(0.02);
    expect(book.pending).toBe(false);
  });

  it('makes everything whole at once on clear, and says nothing when there was nothing', () => {
    const book = new EmergenceBook();
    book.clear();
    expect(book.revision).toBe(0);
    book.schedule({ stars: [{ id: 1, after: 5 }], threads: [] });
    const laid = book.revision;
    book.clear();
    expect(book.starAt(1)).toBe(NO_EMERGE);
    expect(book.revision).toBe(laid + 1);
  });

  it('replaces the moments of an earlier answer', () => {
    const book = new EmergenceBook();
    book.schedule({ stars: [{ id: 1, after: 1 }], threads: [] });
    book.schedule({ stars: [{ id: 2, after: 1 }], threads: [] });
    expect(book.starAt(1)).toBe(NO_EMERGE);
    expect(book.starAt(2)).toBe(1);
  });
});
