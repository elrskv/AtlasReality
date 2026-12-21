// The writing machine for links (spec F002 1.2, clarification 24; plan decisions 2 and 6): the press, the ends,
// the notes, the wait for the other operation (14b, 14f), a writing of another device (14e).

import { describe, expect, it } from 'vitest';
import type { KnowledgeView, WrittenKnowledge } from '../core/model';
import type { AtlasApi } from '../core/ports';
import { fail, ok, type Result } from '../core/result';
import { flush } from '../core/testing';
import { linksView, note, rig, script, view, written } from './cardWritingTesting';

const answer = (v: KnowledgeView, dry = false, untargeted = 0): Result<WrittenKnowledge> =>
  ok({ view: v, dry, untargeted });

const busy = (code: string): Result<WrittenKnowledge> => fail('service', 'занято', code, 409);
const lost = (): Result<WrittenKnowledge> => fail('offline', 'нет связи');

/** An api whose calls to `proposeLinks` and `writeCard` are counted. */
function counting(api: Partial<AtlasApi>): { api: Partial<AtlasApi>; calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    api: {
      ...api,
      proposeLinks: (id) => {
        calls.push('links');
        return api.proposeLinks?.(id) ?? Promise.resolve(lost());
      },
      writeCard: (id) => {
        calls.push('card');
        return api.writeCard?.(id) ?? Promise.resolve(lost());
      },
    },
  };
}

describe('the press of «Связи»', () => {
  it('ways come: the end is «links», own, the note kind is links and is erased', async () => {
    const r = rig({ proposeLinks: () => Promise.resolve(answer(linksView({ ways: true }))) });
    const pressed = r.writing.links(1);
    expect(r.notes.held.get(1)?.kind).toBe('links');
    expect(r.writing.entries.value.get(1)?.kind).toBe('links');
    await pressed;
    expect(r.ends).toMatchObject([{ id: 1, kind: 'links', result: 'ready', own: true }]);
    expect(r.ends[0]?.onlyNew).not.toBe(true);
    expect(r.writing.entries.value.size).toBe(0);
    expect(r.notes.held.size).toBe(0);
    expect(r.saved).toEqual([]);
  });

  it('a card came with the answer: the end is «card», handed to the check', async () => {
    const r = rig({ proposeLinks: () => Promise.resolve(answer(view(1, 'plain'))) });
    await r.writing.links(1);
    expect(r.ends).toMatchObject([{ id: 1, kind: 'card', result: 'ready', own: true }]);
    expect(r.saved).toEqual([1]);
  });

  it('an answer with no ways and no card is silent: no end, the ring goes out, the press is forgotten', async () => {
    const r = rig({ proposeLinks: () => Promise.resolve(answer(linksView())) });
    await r.writing.links(1);
    expect(r.ends).toEqual([]);
    expect(r.writing.entries.value.size).toBe(0);
    expect(r.notes.held.size).toBe(0);
    expect(r.events).toContain('failed 1');
  });

  it('a trial answer whose ways all lack a target: «ready» with the sign that only new knowledge came', async () => {
    const r = rig({ proposeLinks: () => Promise.resolve(answer(linksView(), true, 3)) }, { dry: true });
    await r.writing.links(1);
    expect(r.ends).toMatchObject([{ kind: 'links', result: 'ready', onlyNew: true }]);
    expect(r.saved).toEqual([]);
  });

  it('a trial answer with a target: an ordinary «ready» end', async () => {
    const r = rig(
      { proposeLinks: () => Promise.resolve(answer(linksView({ ways: true }), true, 1)) },
      { dry: true },
    );
    await r.writing.links(1);
    expect(r.ends).toMatchObject([{ kind: 'links', result: 'ready' }]);
    expect(r.ends[0]?.onlyNew).not.toBe(true);
  });

  it('a second press while it goes on does nothing', async () => {
    const { api, calls } = counting({ proposeLinks: () => new Promise<never>(() => undefined) });
    const r = rig(api);
    void r.writing.links(1);
    await r.writing.links(1);
    expect(calls).toEqual(['links']);
  });

  it('the service refuses (504): the text and «Повторить», the failed end of kind links', async () => {
    const r = rig({
      proposeLinks: () =>
        Promise.resolve(fail<WrittenKnowledge>('service', 'ИИ не ответил', 'ai-timeout', 504)),
    });
    await r.writing.links(1);
    const entry = r.writing.entries.value.get(1);
    expect(entry).toMatchObject({ phase: 'failed', kind: 'links', error: 'ИИ не ответил', retry: true });
    expect(r.ends).toMatchObject([{ kind: 'links', result: 'failed', own: true, reason: 'ИИ не ответил' }]);
    expect(r.notes.held.size).toBe(0);
  });

  it('404: the text without «Повторить», the note erased', async () => {
    const r = rig({ proposeLinks: () => Promise.resolve(fail('service', 'нет знания', 'not-found', 404)) });
    await r.writing.links(1);
    expect(r.writing.entries.value.get(1)).toMatchObject({
      phase: 'failed',
      error: 'нет знания',
      retry: false,
    });
    expect(r.notes.held.size).toBe(0);
  });

  it('a trial 409 is the service text and «Повторить», no search', async () => {
    const { api, calls } = counting({ proposeLinks: () => Promise.resolve(busy('links-in-progress')) });
    const r = rig({ ...api, knowledge: script(ok(linksView({ writing: true }))) }, { dry: true });
    await r.writing.links(1);
    await r.clock.advance(5_000);
    expect(r.writing.entries.value.get(1)).toMatchObject({ phase: 'failed', error: 'занято', retry: true });
    expect(r.reads).toEqual([]);
    expect(calls).toEqual(['links']);
  });

  it('«Повторить» sends the links again', async () => {
    const { api, calls } = counting({
      proposeLinks: script(
        fail('service', 'ИИ не ответил', 'ai-timeout', 504),
        answer(linksView({ ways: true })),
      ),
    });
    const r = rig(api);
    await r.writing.links(1);
    await r.writing.retry(1);
    expect(calls).toEqual(['links', 'links']);
    expect(r.ends.map((end) => end.result)).toEqual(['failed', 'ready']);
  });
});

describe('14b: the search after a lost answer of links', () => {
  it('the sign true, then ways: ready of kind links, the note erased', async () => {
    const r = rig({
      proposeLinks: () => Promise.resolve(lost()),
      knowledge: script(ok(linksView({ writing: true })), ok(linksView({ ways: true }))),
    });
    await r.writing.links(1);
    await r.clock.advance(2_000);
    expect(r.ends).toMatchObject([{ kind: 'links', result: 'ready', own: true }]);
    expect(r.notes.held.size).toBe(0);
  });

  it('a 409 of its own code is the same search', async () => {
    const r = rig({
      proposeLinks: () => Promise.resolve(busy('links-in-progress')),
      knowledge: script(ok(linksView({ writing: true })), ok(linksView({ ways: true }))),
    });
    await r.writing.links(1);
    await r.clock.advance(2_000);
    expect(r.ends).toMatchObject([{ kind: 'links', result: 'ready' }]);
  });

  it('the sign seen, then no ways: forgotten in silence (a trial suggestion or a failure)', async () => {
    const r = rig({
      proposeLinks: () => Promise.resolve(lost()),
      knowledge: script(ok(linksView({ writing: true })), ok(linksView())),
    });
    await r.writing.links(1);
    await r.clock.advance(2_000);
    expect(r.ends).toEqual([]);
    expect(r.writing.entries.value.size).toBe(0);
    expect(r.notes.held.size).toBe(0);
  });

  it('never seen: waits 10 s, then forgets in silence', async () => {
    const r = rig({ proposeLinks: () => Promise.resolve(lost()), knowledge: script(ok(linksView())) });
    await r.writing.links(1);
    await r.clock.advance(8_000);
    expect(r.writing.entries.value.get(1)?.phase).toBe('writing');
    await r.clock.advance(2_000);
    expect(r.writing.entries.value.size).toBe(0);
    expect(r.ends).toEqual([]);
  });

  it('a card came meanwhile: the end is «card»', async () => {
    const r = rig({
      proposeLinks: () => Promise.resolve(lost()),
      knowledge: script(ok(linksView({ writing: true })), ok(view(1, 'plain'))),
    });
    await r.writing.links(1);
    await r.clock.advance(2_000);
    expect(r.ends).toMatchObject([{ kind: 'card', result: 'ready' }]);
  });

  it('after a reload the note of links is searched for, and its end is own', async () => {
    const r = rig({ knowledge: script(ok(linksView({ ways: true }))) });
    r.notes.save(note(1, 'links', 0, true));
    r.writing.resume();
    await flush();
    expect(r.ends).toMatchObject([{ id: 1, kind: 'links', result: 'ready', own: true }]);
    expect(r.notes.held.size).toBe(0);
  });

  it("another tab's note of links: looked for, the outcome settled into the note", async () => {
    const r = rig({ knowledge: script(ok(linksView({ ways: true }))) });
    r.notes.save(note(1, 'links', 0, true, 'tab2'));
    r.writing.resume();
    await flush();
    expect(r.ends).toMatchObject([{ kind: 'links', own: false }]);
    expect(r.notes.held.get(1)?.outcome?.result).toBe('ready');
  });
});

describe('14f: waiting for the other operation', () => {
  it('links pressed, the card is written: waits for the sign, then sends the links once', async () => {
    const { api, calls } = counting({
      proposeLinks: script(busy('card-in-progress'), answer(linksView({ ways: true }))),
      knowledge: script(
        ok(linksView({ cardWriting: true })),
        ok(linksView({ cardWriting: true })),
        ok(linksView()),
      ),
    });
    const r = rig(api);
    await r.writing.links(1);
    await flush();
    expect(calls).toEqual(['links']);
    expect(r.writing.entries.value.get(1)?.phase).toBe('writing');
    await r.clock.advance(4_000);
    expect(calls).toEqual(['links', 'links']);
    expect(r.reads).toEqual([0, 2_000, 4_000]);
    expect(r.ends).toMatchObject([{ kind: 'links', result: 'ready', own: true }]);
  });

  it('the card sign never seen: after 10 s from the press the links are sent', async () => {
    const { api, calls } = counting({
      proposeLinks: script(busy('card-in-progress'), answer(linksView({ ways: true }))),
      knowledge: script(ok(linksView())),
    });
    const r = rig(api);
    await r.writing.links(1);
    await r.clock.advance(9_000);
    expect(calls).toEqual(['links']);
    await r.clock.advance(1_000);
    expect(calls).toEqual(['links', 'links']);
    expect(r.ends).toMatchObject([{ kind: 'links', result: 'ready' }]);
  });

  it('a card came while waiting: the end is «card», own, and no second links call', async () => {
    const { api, calls } = counting({
      proposeLinks: script(busy('card-in-progress')),
      knowledge: script(ok(linksView({ cardWriting: true })), ok(view(1, 'plain'))),
    });
    const r = rig(api);
    await r.writing.links(1);
    await r.clock.advance(2_000);
    expect(calls).toEqual(['links']);
    expect(r.ends).toMatchObject([{ id: 1, kind: 'card', result: 'ready', own: true }]);
    expect(r.writing.entries.value.size).toBe(0);
    expect(r.notes.held.size).toBe(0);
    expect(r.saved).toEqual([1]);
  });

  it('a second 409 is the service text and «Повторить», the note erased', async () => {
    const r = rig({
      proposeLinks: script(busy('card-in-progress')),
      knowledge: script(ok(linksView({ cardWriting: true })), ok(linksView())),
    });
    await r.writing.links(1);
    await r.clock.advance(2_000);
    expect(r.writing.entries.value.get(1)).toMatchObject({ phase: 'failed', error: 'занято', retry: true });
    expect(r.ends).toMatchObject([{ kind: 'links', result: 'failed' }]);
    expect(r.notes.held.size).toBe(0);
  });

  it('the count of 10 s restarts at the resend: a lost answer of it is forgotten 10 s later', async () => {
    const r = rig({
      proposeLinks: script(busy('card-in-progress'), lost()),
      knowledge: script(ok(linksView({ cardWriting: true })), ok(linksView())),
    });
    await r.writing.links(1);
    await r.clock.advance(2_000);
    expect(r.notes.held.get(1)?.pressedAt).toBe(2_000);
    await r.clock.advance(9_900);
    expect(r.writing.entries.value.get(1)?.phase).toBe('writing');
    await r.clock.advance(200);
    expect(r.writing.entries.value.size).toBe(0);
    expect(r.ends).toEqual([]);
  });

  it('the card pressed, the links are asked for: waits for the links sign, then sends the card once', async () => {
    const { api, calls } = counting({
      writeCard: script(busy('links-in-progress'), written(view(1, 'plain'))),
      knowledge: script(ok(linksView({ writing: true })), ok(linksView())),
    });
    const r = rig(api);
    await r.writing.write(1);
    await flush();
    expect(calls).toEqual(['card']);
    await r.clock.advance(2_000);
    expect(calls).toEqual(['card', 'card']);
    expect(r.ends).toMatchObject([{ kind: 'card', result: 'ready', own: true }]);
  });

  it('the card pressed, the links never seen: 10 s, then the card; a second 409 is the text', async () => {
    const { api, calls } = counting({
      writeCard: script(busy('links-in-progress')),
      knowledge: script(ok(linksView())),
    });
    const r = rig(api);
    await r.writing.write(1);
    await r.clock.advance(10_000);
    expect(calls).toEqual(['card', 'card']);
    expect(r.writing.entries.value.get(1)).toMatchObject({ phase: 'failed', kind: 'card', error: 'занято' });
  });

  it('a lost read is looked at again; a gone knowledge is forgotten in silence', async () => {
    const r = rig({
      proposeLinks: script(busy('card-in-progress')),
      knowledge: script(fail('offline', 'нет'), fail('service', 'нет', 'not-found', 404)),
    });
    await r.writing.links(1);
    await r.clock.advance(2_000);
    expect(r.reads).toEqual([0, 2_000]);
    expect(r.writing.entries.value.size).toBe(0);
    expect(r.ends).toEqual([]);
    expect(r.notes.held.size).toBe(0);
  });
});
