import { signal } from '@preact/signals-core';
import { describe, expect, it } from 'vitest';
import { Bench, land } from './journeyTesting';
import type { ConstellationInfo, KnowledgeId, KnowledgeView, LargeArea } from './model';
import { SkyLabels } from './skyLabels';
import { StarStore, type Star } from './stars';
import { knowledgeView, starInfo, stubApi, way } from './testing';
import { levelAt, type Level } from './views';

const star = (
  id: number,
  largeArea: LargeArea | null,
  position: Star['position'] = [id * 10, 0, 0],
): Star => ({
  id,
  name: `star ${String(id)}`,
  kind: null,
  largeArea,
  generality: 1,
  position,
  visited: false,
});

function bench(): {
  labels: SkyLabels;
  level: ReturnType<typeof signal<Level>>;
  store: StarStore;
  hinted: ReturnType<typeof signal<KnowledgeId | null>>;
  knowledge: ReturnType<typeof signal<KnowledgeView | null>>;
} {
  const store = new StarStore();
  store.put('sky', { stars: [star(1, 'space'), star(2, 'space'), star(3, 'life')], threads: [] });
  const level = signal<Level>('sky');
  const hinted = signal<KnowledgeId | null>(null);
  const knowledge = signal<KnowledgeView | null>(knowledgeView(1, [way(2, 'cause')]));
  const constellations = signal<readonly ConstellationInfo[]>([
    { questionId: 1, question: 'q', steps: [1, 2, 3] },
  ]);
  const labels = new SkyLabels({ knowledge, constellations, hinted, hintedArea: signal(null), level }, store);
  return { labels, level, store, hinted, knowledge };
}

describe('SkyLabels', () => {
  it('shows the area of each constellation at the whole sky only', () => {
    const { labels, level } = bench();
    expect(labels.areas.value.map((a) => a.area)).toEqual(['space']);
    level.value = 'constellation';
    expect(labels.areas.value).toEqual([]);
    level.value = 'star';
    expect(labels.areas.value).toEqual([]);
  });

  it('shows no area while a wide constellation is framed, however far the eye stands', () => {
    const testBench = new Bench();
    // Placed first, the stars keep these places when the sky is entered.
    testBench.stars.put('wide', {
      stars: [star(1, 'space', [-420, 0, 0]), star(2, 'space', [420, 0, 0])],
      threads: [],
    });
    const journey = testBench.make(stubApi());
    journey.enter({
      constellations: [{ questionId: 1, question: 'q', steps: [1, 2] }],
      stars: [
        { ...starInfo(1), largeArea: 'space' },
        { ...starInfo(2), largeArea: 'space' },
      ],
      standingAt: null,
    });
    land(journey);
    const labels = new SkyLabels(journey, testBench.stars);
    // The eye stands so far that the distance alone says «the whole sky»; the view is a constellation.
    expect(levelAt(testBench.camera.distance, testBench.camera.aspect)).toBe('sky');
    expect(journey.level.value).toBe('constellation');
    expect(labels.areas.value).toEqual([]);
  });

  it('follows the stars the sky shows', () => {
    const { labels, store } = bench();
    store.put('more', { stars: [star(4, 'math')], threads: [] });
    expect(labels.areas.value).toHaveLength(1);
    store.remove('sky');
    expect(labels.areas.value).toEqual([]);
  });

  it('makes a plate for the named star and closes the cursor on a way', () => {
    const { labels, hinted } = bench();
    expect(labels.plate.value).toBeNull();
    expect(labels.onWay.value).toBe(false);
    hinted.value = 2;
    expect(labels.plate.value?.caption).toBe('связано');
    expect(labels.onWay.value).toBe(true);
    hinted.value = 3;
    expect(labels.plate.value?.isWay).toBe(false);
    expect(labels.onWay.value).toBe(false);
  });
});
