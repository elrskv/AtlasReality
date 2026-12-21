import { signal } from '@preact/signals-core';
import { describe, expect, it, vi } from 'vitest';
import { CardSky, type CardSkyTexts } from './cardSky';
import type { Writing } from './cardWriting';
import { arrival, Bench, flush, land, sky } from '../journey/journeyTesting';
import { KnowledgeBook } from './knowledgeBook';
import type { KnowledgeId, KnowledgeView, Way } from '../core/model';
import { ok } from '../core/result';
import { cardOf, knowledgeView, stubApi, way } from '../core/testing';
import { WAYS_FADE_SECONDS, WAYS_GROW_SECONDS } from '../sky/waysTurn';

const TEXTS = { writing: 'writing', noWays: 'no ways', noWaysMore: 'no ways, more' };
const FOG = [way(10, 'cause'), way(11)];

const targets = (view: KnowledgeView | null): number[] =>
  view?.ways.map((w) => w.to) ?? view?.card?.links.map((l) => l.to ?? 0) ?? [];

/** Star 1 with a card of `links` — what the service answers to the press. */
const withCard = (
  links: readonly Way[],
  overrides: Parameters<typeof cardOf>[1] = {},
  trial: KnowledgeView['trial'] = null,
): KnowledgeView => ({ ...knowledgeView(1, FOG, cardOf(links, overrides)), trial });

/** The author at star 1, the sky's knowledge of it being the fog's ways; `answers` are the next snapshots. */
async function rig(texts: CardSkyTexts = TEXTS) {
  const bench = new Bench();
  const answers: KnowledgeView[] = [];
  const book = new KnowledgeBook(
    stubApi({
      fly: (to) => Promise.resolve(ok(arrival(to, 4, to === 1 ? FOG : [way(20)]))),
      writeCard: () =>
        Promise.resolve(ok({ view: answers.shift() ?? withCard([]), dry: false, untargeted: 0 })),
    }),
  );
  const journey = bench.make(book);
  const entries = signal<ReadonlyMap<KnowledgeId, Writing>>(new Map());
  const cardSky = new CardSky({ book, journey, writing: { entries }, texts });
  const refresh = vi.spyOn(journey, 'refresh');
  journey.enter(sky);
  await journey.flyTo(1);
  land(journey);
  return { bench, book, journey, cardSky, entries, refresh, answers };
}

const press = async (r: Awaited<ReturnType<typeof rig>>, answer: KnowledgeView): Promise<void> => {
  r.answers.push(answer);
  await r.book.writeCard(1);
  await flush();
};

describe('the turn of the ways', () => {
  it('other ways start the turn; the journey refreshes in the middle of it, not before', async () => {
    const r = await rig();
    expect(targets(r.journey.knowledge.value)).toEqual([10, 11]);
    await press(r, withCard([way(12), way(13)]));
    expect(r.cardSky.turn.fading).toBe(true);
    expect(r.refresh).not.toHaveBeenCalled();
    r.cardSky.advance(WAYS_FADE_SECONDS / 2);
    expect(r.cardSky.turn.alpha).toBeCloseTo(0.5);
    expect(r.refresh).not.toHaveBeenCalled();
    expect(r.journey.ways.value?.ways.map((w) => w.to)).toEqual([10, 11]);
    r.cardSky.advance(WAYS_FADE_SECONDS / 2);
    expect(r.refresh).toHaveBeenCalledTimes(1);
    expect(r.journey.ways.value?.ways.map((w) => w.to)).toEqual([12, 13]);
    expect(r.cardSky.turn.grow).toBeCloseTo(0);
    r.cardSky.advance(WAYS_GROW_SECONDS);
    expect([r.cardSky.turn.alpha, r.cardSky.turn.grow, r.cardSky.turn.turning]).toEqual([1, 1, false]);
  });

  it('the same ways touch neither the turn nor the journey', async () => {
    const r = await rig();
    await press(r, withCard(FOG, { description: 'a card the ways of which are the fog’s' }));
    expect(r.cardSky.turn.turning).toBe(false);
    // The card itself is taken quietly, with no turn: atlas mode reads it.
    expect(r.refresh).toHaveBeenCalledTimes(1);
    expect(r.journey.knowledge.value?.card).not.toBeNull();
    await press(r, withCard(FOG, { description: 'the same ways again' }));
    r.cardSky.advance(2);
    expect(r.cardSky.turn.turning).toBe(false);
    expect(r.refresh).toHaveBeenCalledTimes(1);
  });

  it('starts the turn when the journey shows its knowledge after the book took a newer one', async () => {
    const r = await rig();
    const flight = r.journey.flyTo(2);
    await flush();
    r.answers.push({ ...withCard([way(30)]), star: { ...withCard([]).star, id: 2 } });
    await r.book.writeCard(2);
    await flight;
    land(r.journey);
    await flush();
    expect(r.journey.standingAt.value).toBe(2);
    expect(r.cardSky.turn.fading).toBe(true);
    r.cardSky.advance(WAYS_FADE_SECONDS);
    expect(r.journey.ways.value?.ways.map((w) => w.to)).toEqual([30]);
  });

  it('other targets, other families and other captions are other ways', async () => {
    const r = await rig();
    await press(r, withCard([way(10, 'history'), way(11)]));
    expect(r.cardSky.turn.fading).toBe(true);
  });

  it('leaving the star within the fade cancels the turn', async () => {
    const r = await rig();
    await press(r, withCard([way(12)]));
    r.cardSky.advance(WAYS_FADE_SECONDS / 2);
    await r.journey.flyTo(2);
    expect([r.cardSky.turn.alpha, r.cardSky.turn.grow, r.cardSky.turn.turning]).toEqual([1, 1, false]);
    r.cardSky.advance(5);
    expect(r.refresh).not.toHaveBeenCalled();
    expect(r.journey.standingAt.value).toBe(2);
    expect(r.journey.ways.value?.ways.map((w) => w.to)).toEqual([20]);
  });

  it('the swap takes the latest snapshot, and a new answer in the fade does not restart it', async () => {
    const r = await rig();
    await press(r, withCard([way(12)]));
    r.cardSky.advance(0.2);
    await press(r, withCard([way(13), way(14)]));
    expect(r.cardSky.turn.alpha).toBeCloseTo(0.5);
    r.cardSky.advance(0.2);
    expect(r.refresh).toHaveBeenCalledTimes(1);
    expect(r.refresh.mock.calls[0]?.[0].card?.links.map((l) => l.to)).toEqual([13, 14]);
    expect(r.journey.ways.value?.ways.map((w) => w.to)).toEqual([13, 14]);
  });

  it('a latest snapshot with the ways already drawn ends the turn with no swap of the ways', async () => {
    const r = await rig();
    await press(r, withCard([way(12)]));
    r.cardSky.advance(0.2);
    await press(r, withCard(FOG));
    r.cardSky.advance(5);
    // Only its card is taken, quietly; the ways drawn stay.
    expect(r.refresh).toHaveBeenCalledTimes(1);
    expect(r.journey.ways.value?.ways.map((w) => w.to)).toEqual([10, 11]);
    expect(r.cardSky.turn.turning).toBe(false);
  });

  it('an answer during the growth turns the ways again', async () => {
    const r = await rig();
    await press(r, withCard([way(12)]));
    r.cardSky.advance(WAYS_FADE_SECONDS + 0.2);
    await press(r, withCard([way(15)]));
    expect([r.cardSky.turn.fading, r.cardSky.turn.alpha]).toEqual([true, 1]);
    r.cardSky.advance(WAYS_FADE_SECONDS);
    expect(r.journey.ways.value?.ways.map((w) => w.to)).toEqual([15]);
  });

  it('knowledge of another star changes nothing here', async () => {
    const r = await rig();
    r.answers.push({ ...withCard([way(12)]), star: { ...withCard([]).star, id: 3 } });
    await r.book.writeCard(3);
    expect(r.cardSky.turn.turning).toBe(false);
  });
});

describe('the second line of a label', () => {
  const write = (kind: 'card' | 'more', phase: 'writing' | 'failed'): Writing => ({
    kind,
    phase,
    pressedAt: 0,
    p50: 8,
    seenWriting: false,
    op: 'op',
    error: null,
  });

  it('«пишется…» stands under the stars being written, not under a failed one', async () => {
    const r = await rig();
    r.entries.value = new Map([
      [5, write('card', 'writing')],
      [6, write('card', 'failed')],
    ]);
    expect([...r.cardSky.notes.value]).toEqual([[5, 'writing']]);
  });

  it('«путей нет…» stands under the current star with a saved card with no way: with «Ещё» until extended', async () => {
    const r = await rig();
    expect(r.cardSky.notes.value.size).toBe(0);
    await press(r, withCard([]));
    r.cardSky.advance(WAYS_FADE_SECONDS);
    expect([...r.cardSky.notes.value]).toEqual([[1, TEXTS.noWaysMore]]);
    // «Ещё» was written: the ways are the same (none), the journey is not touched, the line follows the card.
    await press(r, withCard([], { extended: true }));
    expect([...r.cardSky.notes.value]).toEqual([[1, TEXTS.noWays]]);
    expect(r.refresh).toHaveBeenCalledTimes(1);
  });

  it('waits for the swap: over ways still drawn there is no line', async () => {
    const r = await rig();
    await press(r, withCard([]));
    expect(r.cardSky.notes.value.size).toBe(0);
  });

  it('without «Ещё» once the card is extended', async () => {
    const r = await rig();
    await press(r, withCard([], { extended: true }));
    r.cardSky.advance(WAYS_FADE_SECONDS);
    expect([...r.cardSky.notes.value]).toEqual([[1, TEXTS.noWays]]);
  });

  it('keeps «путей нет…» after a trial «more» with no way, now without «Ещё»', async () => {
    const r = await rig();
    await press(r, withCard([]));
    r.cardSky.advance(WAYS_FADE_SECONDS);
    await press(r, withCard([], {}, 'more'));
    expect([...r.cardSky.notes.value]).toEqual([[1, TEXTS.noWays]]);
  });

  it('has no «путей нет…» under a card with a way, a trial card, or no card', async () => {
    const r = await rig();
    await press(r, withCard([way(12)]));
    r.cardSky.advance(WAYS_FADE_SECONDS);
    expect(r.cardSky.notes.value.size).toBe(0);
    await press(r, withCard([], {}, 'card'));
    r.cardSky.advance(WAYS_FADE_SECONDS + WAYS_GROW_SECONDS);
    // A trial card with no link that has a target keeps the ways the star had.
    expect(r.cardSky.notes.value.size).toBe(0);
  });

  it('«ищутся связи…» stands under a star whose links are being sought, «пишется…» under a card', async () => {
    const r = await rig({ ...TEXTS, linksWriting: 'seeking' });
    r.entries.value = new Map([
      [5, { ...write('card', 'writing'), kind: 'links' }],
      [6, write('card', 'writing')],
      [7, { ...write('card', 'failed'), kind: 'links' }],
    ]);
    expect([...r.cardSky.notes.value]).toEqual([
      [5, 'seeking'],
      [6, 'writing'],
    ]);
  });

  it('«пишется…» wins over «путей нет…» on the current star', async () => {
    const r = await rig();
    await press(r, withCard([]));
    r.cardSky.advance(WAYS_FADE_SECONDS);
    r.entries.value = new Map([[1, write('more', 'writing')]]);
    expect([...r.cardSky.notes.value]).toEqual([[1, TEXTS.writing]]);
  });
});
