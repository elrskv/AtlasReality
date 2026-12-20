import { signal } from '@preact/signals-core';
import { describe, expect, it } from 'vitest';
import type { ConstellationInfo, KnowledgeId, Way } from '../core/model';
import { linksOff, SkyLinks } from './skyLinks';
import { StarStore, type Star } from './stars';
import type { WaysShown } from './ways';

const star = (id: number): Star => ({
  id,
  name: `star ${String(id)}`,
  kind: null,
  largeArea: null,
  generality: 1,
  position: [id * 10, 0, 0],
  visited: false,
});
const way = (to: number): Way => ({
  to,
  name: `way ${String(to)}`,
  kind: null,
  family: 'structure',
  label: null,
  claim: null,
  status: null,
  confirmed: true,
});
const shown = (...to: number[]): WaysShown => ({ ways: to.map(way), remaining: 0, canPage: false });

/** A sky with star 1 as the current star, ways to 2 and 3, and a route 1-4-5. */
function makeSky() {
  const store = new StarStore();
  const stars = [1, 2, 3, 4, 5].map(star);
  const threads = [
    { from: 1, to: 2, family: null },
    { from: 1, to: 3, family: null },
    { from: 4, to: 5, family: null },
  ];
  store.put('sky', { stars, threads });
  const hinted = signal<KnowledgeId | null>(null);
  const ways = signal<WaysShown | null>(shown(2, 3));
  const constellations = signal<readonly ConstellationInfo[]>([
    { questionId: 1, question: 'q?', steps: [4, 5] },
  ]);
  const links = new SkyLinks({ store, constellations, standingAt: signal(1), ways, hinted });
  return { store, hinted, ways, links, stars, threads };
}

describe('SkyLinks with a batch hidden', () => {
  it('13b: draws no thread of the hidden batch, and all of it again when it is shown', () => {
    const store = new StarStore();
    store.put('sky', { stars: [1, 2, 3].map(star), threads: [] });
    store.put('ways', { stars: [], threads: [{ from: 1, to: 2, family: 'cause' }] });
    store.put('links-show', { stars: [], threads: [{ from: 3, to: 2, family: 'cause' }] });
    const hiddenBatch = signal<string | null>('ways');
    const links = new SkyLinks({
      store,
      constellations: signal([]),
      standingAt: signal(3),
      ways: signal(shown(2)),
      hinted: signal(null),
      hiddenBatch,
    });
    expect(links.set.value.links.map((l) => `${String(l.from)}-${String(l.to)}`)).toEqual(['3-2']);
    hiddenBatch.value = null;
    expect(links.set.value.links).toHaveLength(2);
  });
});

describe('SkyLinks', () => {
  it('lights the way under the cursor and brings it up with the time', () => {
    const { hinted, links } = makeSky();
    hinted.value = 2;
    links.advance(0.125);
    expect(links.glow.litId).toBe(2);
    expect(links.glow.litK).toBeCloseTo(0.5, 6);
  });

  it('lights nothing for a star of a route step, which is no way', () => {
    const { hinted, links } = makeSky();
    hinted.value = 5;
    links.advance(0.5);
    expect(links.glow.litId).toBe(-1);
  });

  it('lights nothing for a star that is no link at all, and puts the light out when the cursor leaves', () => {
    const { hinted, links } = makeSky();
    hinted.value = 2;
    links.advance(0.5);
    hinted.value = 99;
    links.advance(0.5);
    expect(links.glow.litId).toBe(-1);
    expect(links.glow.fadingId).toBe(-1);
  });

  it('keeps the light when the set changes and the way stays in it', () => {
    const { hinted, store, stars, threads, links } = makeSky();
    hinted.value = 2;
    links.advance(0.5);
    const before = links.set.peek();
    store.put('sky', { stars, threads });
    links.advance(0.01);
    expect(links.set.peek()).not.toBe(before);
    expect(links.glow.litId).toBe(2);
  });

  it('drops the light at once when the set changes and the way is gone', () => {
    const { hinted, ways, links } = makeSky();
    hinted.value = 2;
    links.advance(0.5);
    ways.value = shown(3);
    links.advance(0.01);
    expect(links.glow.litId).toBe(-1);
    expect(links.glow.litK).toBe(0);
  });

  it('draws nothing when it is off', () => {
    const { store, hinted, ways } = makeSky();
    const off = new SkyLinks(
      { store, constellations: signal([]), standingAt: signal(1), ways, hinted },
      { off: true },
    );
    expect(off.set.peek().links).toHaveLength(0);
  });
});

describe('linksOff', () => {
  it('is on only for ?links=off on the development server', () => {
    expect(linksOff('off', true)).toBe(true);
    expect(linksOff('off', false)).toBe(false);
    expect(linksOff(null, true)).toBe(false);
    expect(linksOff('on', true)).toBe(false);
  });
});
