// The book and the answer of asking for links (plan F002 1.2, tests 14e and 14g).

import { describe, expect, it } from 'vitest';
import type { KnowledgeView, WrittenKnowledge } from '../core/model';
import { ok, type Result } from '../core/result';
import { cardOf, knowledgeView, stubApi, way } from '../core/testing';
import { KnowledgeBook } from './knowledgeBook';

function later<T>(): { promise: Promise<Result<T>>; give: (value: Result<T>) => void } {
  let give: (value: Result<T>) => void = () => undefined;
  const promise = new Promise<Result<T>>((resolve) => {
    give = resolve;
  });
  return { promise, give };
}

const bare = (): KnowledgeView => knowledgeView(1);
const withWays = (): KnowledgeView => knowledgeView(1, [way(2), way(3)]);
const answer = (view: KnowledgeView, dry: boolean, untargeted = 0): Result<WrittenKnowledge> =>
  ok({ view, dry, untargeted });

describe('proposeLinks through the book', () => {
  it('an answer is accepted: the book holds the ways and passes the result on', async () => {
    const book = new KnowledgeBook(
      stubApi({ proposeLinks: () => Promise.resolve(answer(withWays(), false)) }),
    );
    const result = await book.proposeLinks(1);
    expect(result).toMatchObject({ ok: true, value: { dry: false } });
    expect(book.peekView(1)?.ways.map((w) => w.to)).toEqual([2, 3]);
    expect(book.peekView(1)?.trial).toBeNull();
  });

  it('14e: a trial answer with a way that has a target is pinned, marked «links»; a later read does not erase it', async () => {
    const book = new KnowledgeBook(
      stubApi({
        proposeLinks: () => Promise.resolve(answer(withWays(), true, 1)),
        knowledge: () => Promise.resolve(ok(bare())),
      }),
    );
    await book.proposeLinks(1);
    expect(book.peekView(1)).toMatchObject({ trial: 'links' });
    expect(book.peekView(1)?.ways).toHaveLength(2);
    await book.knowledge(1);
    expect(book.peekView(1)?.ways).toHaveLength(2);
    expect(book.peekView(1)?.trial).toBe('links');
  });

  it('14e: a write answer erases the pin', async () => {
    const book = new KnowledgeBook(
      stubApi({
        proposeLinks: () => Promise.resolve(answer(withWays(), true, 0)),
        writeCard: () => Promise.resolve(answer(knowledgeView(1, [way(4)], cardOf()), false)),
      }),
    );
    await book.proposeLinks(1);
    await book.writeCard(1);
    expect(book.peekView(1)?.trial).toBeNull();
    expect(book.peekView(1)?.ways.map((w) => w.to)).toEqual([4]);
  });

  it('14e: a trial answer with no way that has a target is not pinned, and changes nothing in the book', async () => {
    const book = new KnowledgeBook(
      stubApi({
        proposeLinks: () => Promise.resolve(answer(bare(), true, 3)),
        knowledge: () => Promise.resolve(ok(bare())),
      }),
    );
    await book.knowledge(1);
    const before = book.peekView(1);
    const result = await book.proposeLinks(1);
    expect(result).toMatchObject({ ok: true, value: { dry: true, untargeted: 3 } });
    expect(book.peekView(1)).toBe(before);
    expect(book.peekView(1)?.trial).toBeNull();
  });

  it('14e: the pin stays under a later read that has other ways, and the pin is not a base for «more»', async () => {
    const book = new KnowledgeBook(
      stubApi({
        proposeLinks: () => Promise.resolve(answer(withWays(), true)),
        knowledge: () => Promise.resolve(ok(knowledgeView(1, [way(9)]))),
      }),
    );
    await book.proposeLinks(1);
    await book.knowledge(1);
    expect(book.peekView(1)?.ways.map((w) => w.to)).toEqual([2, 3]);
    expect(book.savedBaseOf(1)).toBeNull();
  });
});

describe('14g: generations with links', () => {
  it('a read started before the answer of links, arriving after it, does not erase the ways', async () => {
    const read = later<KnowledgeView>();
    const book = new KnowledgeBook(
      stubApi({
        knowledge: () => read.promise,
        proposeLinks: () => Promise.resolve(answer(withWays(), false)),
      }),
    );
    const reading = book.knowledge(1);
    await book.proposeLinks(1);
    read.give(ok(bare()));
    await reading;
    expect(book.peekView(1)?.ways.map((w) => w.to)).toEqual([2, 3]);
  });

  it('the same for a trial answer', async () => {
    const read = later<KnowledgeView>();
    const book = new KnowledgeBook(
      stubApi({
        knowledge: () => read.promise,
        proposeLinks: () => Promise.resolve(answer(withWays(), true)),
      }),
    );
    const reading = book.knowledge(1);
    await book.proposeLinks(1);
    read.give(ok(bare()));
    await reading;
    expect(book.peekView(1)?.ways).toHaveLength(2);
    expect(book.generationOf(1)).toBeGreaterThan(0);
  });

  it('an answer of links is newer than every read started before it', async () => {
    const book = new KnowledgeBook(
      stubApi({
        knowledge: () => Promise.resolve(ok(bare())),
        proposeLinks: () => Promise.resolve(answer(withWays(), false)),
      }),
    );
    await book.knowledge(1);
    const before = book.generationOf(1);
    await book.proposeLinks(1);
    expect(book.generationOf(1)).toBeGreaterThan(before);
  });
});
