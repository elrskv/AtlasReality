import { describe, expect, it } from 'vitest';
import type { Arrival, CardLink, KnowledgeView, WrittenKnowledge } from '../core/model';
import type { AtlasApi } from '../core/ports';
import { fail, ok, type Result } from '../core/result';
import { KnowledgeBook } from './knowledgeBook';
import { cardOf, knowledgeView, stubApi, way } from '../core/testing';

/** A call whose answer the test gives when it likes. */
function later<T>(): { promise: Promise<Result<T>>; give: (value: Result<T>) => void } {
  let give: (value: Result<T>) => void = () => undefined;
  const promise = new Promise<Result<T>>((resolve) => {
    give = resolve;
  });
  return { promise, give };
}

const arrival = (view: KnowledgeView): Arrival => ({
  trail: { standingAt: view.star.id, cameFrom: null },
  knowledge: view,
  firstVisit: false,
});

const link = (to: number | null): CardLink => ({ ...way(1), to });

const pending = (id: number): KnowledgeView => knowledgeView(id, [], cardOf([], { check: 'pending' }));
const done = (id: number): KnowledgeView => knowledgeView(id, [], cardOf([], { check: 'done' }));

const written = (view: KnowledgeView, dry = false): Result<WrittenKnowledge> =>
  ok({ view, dry, untargeted: 0 });

describe('KnowledgeBook generations', () => {
  it('does not bring back an older view when a late flight answer arrives after a newer one was accepted', async () => {
    const flight = later<Arrival>();
    const book = new KnowledgeBook(
      stubApi({ fly: () => flight.promise, knowledge: () => Promise.resolve(ok(done(5))) }),
    );
    const flying = book.fly(5);
    await book.knowledge(5);
    flight.give(ok(arrival(pending(5))));
    const result = await flying;
    expect(book.view(5)?.card?.check).toBe('done');
    expect(result.ok && result.value.knowledge.card?.check).toBe('done');
    expect(result.ok && result.value.trail.standingAt).toBe(5);
  });

  it('lets a later read replace an earlier one', async () => {
    let answer = pending(5);
    const book = new KnowledgeBook(stubApi({ knowledge: () => Promise.resolve(ok(answer)) }));
    await book.knowledge(5);
    answer = done(5);
    await book.knowledge(5);
    expect(book.view(5)?.card?.check).toBe('done');
    expect(book.generationOf(5)).toBe(2);
  });

  it('accepts a write answer at arrival over a read started before it', async () => {
    const read = later<KnowledgeView>();
    const book = new KnowledgeBook(
      stubApi({ knowledge: () => read.promise, writeCard: () => Promise.resolve(written(pending(5))) }),
    );
    const reading = book.knowledge(5);
    await book.writeCard(5);
    read.give(ok(knowledgeView(5)));
    const result = await reading;
    expect(book.view(5)?.card?.check).toBe('pending');
    expect(result.ok && result.value.card?.check).toBe('pending');
  });

  it('takes a read started after a write answer', async () => {
    const book = new KnowledgeBook(
      stubApi({
        knowledge: () => Promise.resolve(ok(done(5))),
        writeCard: () => Promise.resolve(written(pending(5))),
      }),
    );
    await book.writeCard(5);
    await book.knowledge(5);
    expect(book.view(5)?.card?.check).toBe('done');
  });

  it('does not store a failed answer', async () => {
    const book = new KnowledgeBook(
      stubApi({
        knowledge: () => Promise.resolve(fail('offline', 'нет связи')),
        writeCard: () => Promise.resolve(fail('service', 'нет')),
        fly: () => Promise.resolve(fail('offline', 'нет связи')),
        back: () => Promise.resolve(fail('offline', 'нет связи')),
        writeMore: () => Promise.resolve(fail('service', 'нет')),
      }),
    );
    expect((await book.knowledge(5)).ok).toBe(false);
    expect((await book.writeCard(5)).ok).toBe(false);
    expect((await book.writeMore(5)).ok).toBe(false);
    expect((await book.fly(5)).ok).toBe(false);
    expect((await book.back()).ok).toBe(false);
    expect(book.view(5)).toBeUndefined();
    expect(book.generationOf(5)).toBe(0);
  });

  it('keeps the accepted arrival of a back flight under the star it lands on', async () => {
    const book = new KnowledgeBook(stubApi({ back: () => Promise.resolve(ok(arrival(done(3)))) }));
    const result = await book.back();
    expect(result.ok && result.value.knowledge).toBe(book.view(3));
  });
});

describe('KnowledgeBook trial answers', () => {
  const trialApi = (view: KnowledgeView, later: KnowledgeView = knowledgeView(5)): AtlasApi =>
    stubApi({
      writeCard: () => Promise.resolve(written(view, true)),
      writeMore: () => Promise.resolve(written(view, true)),
      knowledge: () => Promise.resolve(ok(later)),
    });

  it('pins a dry card until reload: a later read gives the pinned view and does not unpin', async () => {
    const book = new KnowledgeBook(trialApi(pending(5)));
    const result = await book.writeCard(5);
    expect(result.ok && result.value.dry).toBe(true);
    expect(book.view(5)?.trial).toBe('card');
    const read = await book.knowledge(5);
    expect(read.ok && read.value.trial).toBe('card');
    expect(book.view(5)?.card?.check).toBe('pending');
    await book.knowledge(5);
    expect(book.view(5)?.trial).toBe('card');
    // A reload is a new book: the service's answer stands again.
    const reloaded = new KnowledgeBook(trialApi(pending(5)));
    await reloaded.knowledge(5);
    expect(reloaded.view(5)?.trial).toBeNull();
  });

  it('pins against a flight answer as well', async () => {
    const api = stubApi({
      writeCard: () => Promise.resolve(written(pending(5), true)),
      fly: () => Promise.resolve(ok(arrival(knowledgeView(5)))),
    });
    const book = new KnowledgeBook(api);
    await book.writeCard(5);
    const flown = await book.fly(5);
    expect(flown.ok && flown.value.knowledge.trial).toBe('card');
  });

  it('marks a dry «more» as trial «more»', async () => {
    const book = new KnowledgeBook(trialApi(pending(5)));
    await book.writeMore(5);
    expect(book.view(5)?.trial).toBe('more');
  });

  it('keeps the previous ways when a trial card has no link with a target', async () => {
    const before = knowledgeView(5, [way(7), way(8)]);
    const trial = knowledgeView(5, [], cardOf([link(null)]));
    const book = new KnowledgeBook(trialApi(trial, before));
    await book.knowledge(5);
    await book.writeCard(5);
    expect(book.view(5)?.ways).toEqual([way(7), way(8)]);
    expect(book.view(5)?.card?.links).toHaveLength(1);
  });

  it('takes the ways of a trial card that has a link with a target', async () => {
    const before = knowledgeView(5, [way(7)]);
    const trial = knowledgeView(5, [way(9)], cardOf([link(9), link(null)]));
    const book = new KnowledgeBook(trialApi(trial, before));
    await book.knowledge(5);
    await book.writeCard(5);
    expect(book.view(5)?.ways).toEqual([way(9)]);
  });

  it('keeps the saved base next to a trial «more»', async () => {
    const saved = knowledgeView(
      5,
      [],
      cardOf([], {
        description: 'saved text',
        verification: 'ai_verified',
        check: 'done',
        corrections: ['fix'],
      }),
    );
    const trial = knowledgeView(5, [], cardOf([], { description: 'saved text\n\nmore', check: 'pending' }));
    const book = new KnowledgeBook(trialApi(trial, saved));
    await book.knowledge(5);
    expect(book.savedBaseOf(5)).toBeNull();
    await book.writeMore(5);
    expect(book.savedBaseOf(5)).toEqual({
      verification: 'ai_verified',
      check: 'done',
      corrections: ['fix'],
      savedLength: 'saved text'.length,
    });
    expect(book.view(5)?.trial).toBe('more');
    // The base stays while the trial is pinned, also over a second trial answer.
    await book.writeMore(5);
    expect(book.savedBaseOf(5)?.savedLength).toBe('saved text'.length);
  });

  it('takes the marks of the answer when the check corrected the saved text since the last read', async () => {
    const read = knowledgeView(5, [], cardOf([], { description: 'old text', check: 'pending' }));
    const fixed = { description: 'new text\n\nmore', verification: 'ai_verified', check: 'done' } as const;
    const book = new KnowledgeBook(trialApi(knowledgeView(5, [], cardOf([], fixed)), read));
    await book.knowledge(5);
    await book.writeMore(5);
    expect(book.savedBaseOf(5)).toMatchObject({
      verification: 'ai_verified',
      check: 'done',
      savedLength: 'new text'.length,
    });
  });

  it('has no saved base for a trial «more» without a saved card, or for a trial card', async () => {
    const book = new KnowledgeBook(trialApi(pending(5)));
    await book.writeMore(5);
    expect(book.savedBaseOf(5)).toBeNull();
    const other = new KnowledgeBook(trialApi(pending(5)));
    await other.writeCard(5);
    expect(other.savedBaseOf(5)).toBeNull();
  });
});

describe('KnowledgeBook merged knowledge', () => {
  it('keeps one snapshot under the canonical number; both numbers read it', async () => {
    const book = new KnowledgeBook(stubApi({ knowledge: () => Promise.resolve(ok(done(9))) }));
    await book.knowledge(4);
    expect([...book.views.value.keys()]).toEqual([9]);
    expect(book.view(4)).toBe(book.view(9));
    expect(book.canonicalId(4)).toBe(9);
    expect(book.generationOf(4)).toBe(book.generationOf(9));
  });

  it('shows the window opened by the original number the canonical update', async () => {
    const book = new KnowledgeBook(
      stubApi({
        knowledge: () => Promise.resolve(ok(knowledgeView(9))),
        writeCard: () => Promise.resolve(written(pending(9))),
      }),
    );
    await book.knowledge(4);
    await book.writeCard(4);
    expect(book.view(4)?.card?.check).toBe('pending');
    expect(book.views.value.size).toBe(1);
  });

  it('drops a late read by the original number with the same generation', async () => {
    const late = later<KnowledgeView>();
    let calls = 0;
    const book = new KnowledgeBook(
      stubApi({
        knowledge: () => (++calls === 1 ? late.promise : Promise.resolve(ok(done(9)))),
      }),
    );
    const slow = book.knowledge(4);
    await book.knowledge(4);
    late.give(ok(pending(9)));
    await slow;
    expect(book.view(4)?.card?.check).toBe('done');
  });

  it('ties the original number to the canonical one even when its answer yields to a newer view', async () => {
    const late = later<KnowledgeView>();
    const book = new KnowledgeBook(
      stubApi({ knowledge: (id) => (id === 4 ? late.promise : Promise.resolve(ok(done(9)))) }),
    );
    const slow = book.knowledge(4);
    await book.knowledge(9);
    late.give(ok(pending(9)));
    await slow;
    expect(book.view(4)?.card?.check).toBe('done');
  });

  it('ties the original number to a pinned trial of the canonical one', async () => {
    const book = new KnowledgeBook(
      stubApi({
        knowledge: () => Promise.resolve(ok(done(9))),
        writeCard: () => Promise.resolve(written(pending(9), true)),
      }),
    );
    await book.writeCard(9);
    await book.knowledge(4);
    expect(book.view(4)?.trial).toBe('card');
  });

  it('resolves a late answer naming a number that has been merged since', async () => {
    const late = later<KnowledgeView>();
    const book = new KnowledgeBook(
      stubApi({ knowledge: (id) => (id === 4 ? late.promise : Promise.resolve(ok(done(12)))) }),
    );
    const slow = book.knowledge(4);
    await book.knowledge(9);
    late.give(ok(pending(9)));
    await slow;
    expect(book.view(4)).toBe(book.view(12));
    expect(book.view(9)).toBe(book.view(12));
    expect([...book.views.value.keys()]).toEqual([12]);
  });

  it('moves a snapshot kept under the original number to the canonical one', async () => {
    let answer = knowledgeView(4);
    const book = new KnowledgeBook(stubApi({ knowledge: () => Promise.resolve(ok(answer)) }));
    await book.knowledge(4);
    answer = done(9);
    await book.knowledge(4);
    expect([...book.views.value.keys()]).toEqual([9]);
  });
});

describe('KnowledgeBook pass-through', () => {
  it('passes the other calls to the port unchanged', async () => {
    const calls: string[] = [];
    const reply = <T>(name: string, value: T): (() => Promise<Result<T>>) => {
      return () => {
        calls.push(name);
        return Promise.resolve(ok(value));
      };
    };
    const book = new KnowledgeBook(
      stubApi({
        sky: reply('sky', { constellations: [], stars: [], standingAt: null }),
        trail: reply('trail', { standingAt: null, cameFrom: null }),
      }),
    );
    await book.sky();
    await book.trail();
    const unstubbed = await book.ask('why', 's1');
    expect(calls).toEqual(['sky', 'trail']);
    expect(unstubbed.ok).toBe(false);
    expect((await book.askNext(1, 1, 's2')).ok).toBe(false);
    expect((await book.bySubmission('s1')).ok).toBe(false);
    expect((await book.question(1)).ok).toBe(false);
  });
});
