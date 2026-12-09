import { signal } from '@preact/signals-core';
import { describe, expect, it } from 'vitest';
import { CameraRig } from './camera';
import type { ConstellationInfo, KnowledgeId, KnowledgeView, LargeArea } from './model';
import { SkyLabels } from './skyLabels';
import { StarStore, type Star } from './stars';
import { knowledgeView, way } from './testing';
import { skyOrbit, starOrbit } from './views';

const star = (id: number, largeArea: LargeArea | null): Star => ({
  id,
  name: `star ${String(id)}`,
  kind: null,
  largeArea,
  generality: 1,
  position: [id * 10, 0, 0],
  visited: false,
});

function bench(): {
  labels: SkyLabels;
  camera: CameraRig;
  store: StarStore;
  hinted: ReturnType<typeof signal<KnowledgeId | null>>;
  knowledge: ReturnType<typeof signal<KnowledgeView | null>>;
} {
  const store = new StarStore();
  store.put('sky', { stars: [star(1, 'space'), star(2, 'space'), star(3, 'life')], threads: [] });
  const camera = new CameraRig(skyOrbit([]));
  const hinted = signal<KnowledgeId | null>(null);
  const knowledge = signal<KnowledgeView | null>(knowledgeView(1, [way(2, 'cause')]));
  const constellations = signal<readonly ConstellationInfo[]>([
    { questionId: 1, question: 'q', steps: [1, 2, 3] },
  ]);
  const labels = new SkyLabels(
    { knowledge, constellations, hinted, hintedArea: signal(null) },
    store,
    camera,
  );
  return { labels, camera, store, hinted, knowledge };
}

describe('SkyLabels', () => {
  it('shows the area of each constellation at the whole sky only', () => {
    const { labels, camera } = bench();
    labels.tick();
    expect(labels.level.value).toBe('sky');
    expect(labels.areas.value.map((a) => a.area)).toEqual(['space']);
    camera.flyTo(starOrbit([0, 0, 0]));
    for (let t = 0; t < 10; t += 1 / 30) camera.update(1 / 30);
    labels.tick();
    expect(labels.level.value).toBe('star');
    expect(labels.areas.value).toEqual([]);
  });

  it('follows the stars the sky shows', () => {
    const { labels, store } = bench();
    labels.tick();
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
