import { signal } from '@preact/signals-core';
import { describe, expect, it } from 'vitest';
import { Bench, land } from '../journey/journeyTesting';
import type { ConstellationInfo, KnowledgeId, KnowledgeView, LargeArea } from '../core/model';
import { RouteChoice } from '../sky/routeChoice';
import { SkyLabels } from './skyLabels';
import { LabelKind } from './starLabels';
import { StarStore, type Star } from '../sky/stars';
import { knowledgeView, starInfo, stubApi, way } from '../core/testing';
import { levelAt, type Level } from '../camera/views';
import type { WaysShown } from '../sky/ways';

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
  ways: ReturnType<typeof signal<WaysShown | null>>;
} {
  const store = new StarStore();
  store.put('sky', { stars: [star(1, 'space'), star(2, 'space'), star(3, 'life')], threads: [] });
  const level = signal<Level>('sky');
  const hinted = signal<KnowledgeId | null>(null);
  const knowledge = signal<KnowledgeView | null>(knowledgeView(1, [way(2, 'cause')]));
  const constellations = signal<readonly ConstellationInfo[]>([
    { questionId: 1, question: 'q', steps: [1, 2, 3] },
  ]);
  const ways = signal<WaysShown | null>({ ways: [way(2, 'cause')], remaining: 0, canPage: false });
  const labels = new SkyLabels(
    {
      knowledge,
      constellations,
      hinted,
      hintedArea: signal(null),
      level,
      standingAt: signal(1),
      cameFrom: signal(null),
      ways,
      choice: new RouteChoice(),
    },
    store,
  );
  return { labels, level, store, hinted, knowledge, ways };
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
    const labels = new SkyLabels(
      {
        choice: testBench.choice,
        knowledge: journey.knowledge,
        constellations: journey.constellations,
        hinted: journey.hinted,
        hintedArea: journey.hintedArea,
        level: journey.level,
        standingAt: journey.standingAt,
        cameFrom: journey.cameFrom,
        ways: journey.ways,
      },
      testBench.stars,
    );
    // The eye stands so far that the distance alone says «the whole sky»; the view is a constellation.
    expect(levelAt(testBench.camera.distance, testBench.camera.aspect)).toBe('sky');
    expect(journey.level.value).toBe('constellation');
    expect(labels.areas.value).toEqual([]);
  });

  it('marks the ways of the knowledge they came from (a show of another star has its own)', () => {
    const store = new StarStore();
    store.put('sky', { stars: [star(1, null), star(2, null)], threads: [] });
    const shown = signal<KnowledgeView | null>(knowledgeView(1, [way(2, 'cause')]));
    const labels = new SkyLabels(
      {
        knowledge: signal(null),
        constellations: signal([]),
        hinted: signal(null),
        hintedArea: signal(null),
        level: signal<Level>('star'),
        standingAt: signal(1),
        cameFrom: signal(null),
        ways: signal<WaysShown | null>({ ways: [way(2, 'cause')], remaining: 0, canPage: false }),
        choice: new RouteChoice(),
        marks: (view) => ({ aiMade: view === shown.value, confirmed: view === shown.value }),
        waysOf: shown,
      },
      store,
    );
    expect(labels.starLabels.value.find((c) => c.id === 2)?.confirmed).toBe(true);
    shown.value = null;
    expect(labels.starLabels.value.find((c) => c.id === 2)?.confirmed).toBeUndefined();
  });

  it('follows the stars the sky shows', () => {
    const { labels, store } = bench();
    store.put('more', { stars: [star(4, 'math')], threads: [] });
    expect(labels.areas.value).toHaveLength(1);
    store.remove('sky');
    expect(labels.areas.value).toEqual([]);
  });

  it('names the stars of the route and the ways only below the whole sky', () => {
    const { labels, level, ways, store } = bench();
    store.put('ways', { stars: [star(4, null)], threads: [] });
    expect(labels.starLabels.value).toEqual([]);
    level.value = 'star';
    expect(labels.starLabels.value.map((c) => [c.id, c.kind])).toEqual([
      [1, LabelKind.Current],
      [2, LabelKind.Route],
      [3, LabelKind.Route],
    ]);
    // The way that is also a step is named once; a way off the route is named as a way.
    ways.value = { ways: [way(3, 'cause'), way(4)], remaining: 0, canPage: false };
    level.value = 'constellation';
    expect(labels.starLabels.value.map((c) => c.id)).toEqual([1, 2, 3, 4]);
    expect(labels.starLabels.value.at(-1)?.kind).toBe(LabelKind.Way);
  });

  it('names the current star by what the service says and follows the named star', () => {
    const { labels, level, hinted, knowledge } = bench();
    level.value = 'star';
    expect(labels.starLabels.value[0]?.name).toBe('star 1');
    knowledge.value = knowledgeView(1, [way(2, 'cause')]);
    hinted.value = 3;
    expect(labels.starLabels.value.map((c) => c.kind)).toEqual([
      LabelKind.Current,
      LabelKind.Named,
      LabelKind.Route,
    ]);
    expect(labels.starLabels.value[1]?.id).toBe(3);
  });

  it('has no plate for the current star: its label stands under it already', () => {
    const { labels, hinted } = bench();
    hinted.value = 1;
    expect(labels.plate.value).toBeNull();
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
