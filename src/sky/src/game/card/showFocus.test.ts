// The four signals of the show (criterion 13a, 13b, 13f; plan decision 3).

import { signal } from '@preact/signals-core';
import { describe, expect, it } from 'vitest';
import { bench, waysTo } from './linksShowTesting';
import { guardFocus, showFocus } from './showFocus';
import { CameraRig } from '../camera/camera';
import { Framing } from '../camera/framing';
import { closeUpNearest } from '../camera/views';
import { StarStore, type Star } from '../sky/stars';
import { WAYS_BATCH } from '../journey/waysView';
import { knowledgeView } from '../core/testing';
import type { KnowledgeId, KnowledgeView } from '../core/model';
import { starWays, waysShown, type WaysShown } from '../sky/ways';

function focusBench() {
  const t = bench();
  const ownView = knowledgeView(1, waysTo(4, 5));
  const knowledge = signal<KnowledgeView | null>(ownView);
  const cameFrom = signal<KnowledgeId | null>(9);
  const ways = signal<WaysShown | null>(waysShown(ownView, 'explorer', 0));
  const focus = showFocus(t.show, t.book, { standingAt: t.standingAt, knowledge, cameFrom, ways });
  return { ...t, focus, ways, cameFrom };
}

describe('showFocus', () => {
  it('13a: with no show every signal is the journey', () => {
    const t = focusBench();
    expect(t.focus.standingAt.value).toBe(1);
    expect(t.focus.ways.value).toBe(t.ways.value);
    expect(t.focus.ways.value?.ways).toHaveLength(3);
    expect(t.focus.cameFrom.value).toBe(9);
    expect(t.focus.foreign.value).toBe(false);
    expect(t.focus.lit.value.size).toBe(0);
    expect(t.focus.hiddenBatch.value).toBeNull();
  });

  it('13a, 13f: our own star shows all its ways at once with no paging, and the mode is as before after', () => {
    const t = focusBench();
    t.show.begin(1);
    t.turn.advance(0.4);
    expect(t.focus.standingAt.value).toBe(1);
    expect(t.focus.ways.value?.ways).toHaveLength(5);
    expect(t.focus.ways.value?.canPage).toBe(false);
    expect(t.focus.ways.value?.remaining).toBe(0);
    expect(t.focus.foreign.value).toBe(false);
    expect([...t.focus.lit.value].sort()).toEqual([4, 5, 6, 7, 8]);
    expect(t.focus.cameFrom.value).toBe(9);
    t.show.end('escape');
    t.settle();
    expect(t.focus.ways.value).toBe(t.ways.value);
    expect(t.focus.lit.value.size).toBe(0);
  });

  it('13b: a foreign star is the standing one for the sky, the journey stays where it is', () => {
    const t = focusBench();
    t.show.begin(2);
    t.turn.advance(0.4);
    expect(t.focus.standingAt.value).toBe(2);
    expect(t.standingAt.value).toBe(1);
    expect(t.focus.foreign.value).toBe(true);
    expect(t.focus.knowledge.value?.star.id).toBe(2);
    expect(t.focus.ways.value?.ways.map((w) => w.to)).toEqual([5, 6]);
    expect(t.focus.cameFrom.value).toBeNull();
    expect(t.focus.hiddenBatch.value).toBe(WAYS_BATCH);
    expect([...t.focus.lit.value].sort()).toEqual([5, 6]);
  });

  it('what is drawn changes with the swap of the turn, not when the book takes other knowledge', () => {
    const t = focusBench();
    t.show.begin(2);
    t.turn.advance(0.4);
    t.book.set(knowledgeView(2, waysTo(6, 3)));
    expect(t.focus.ways.value?.ways.map((w) => w.to)).toEqual([5, 6]);
    expect(t.focus.knowledge.value?.ways).toHaveLength(2);
    t.settle();
    expect(t.focus.ways.value?.ways.map((w) => w.to)).toEqual([6, 7, 8]);
  });

  it('13f: seven ways come all at once, from the knowledge the book holds now', () => {
    const t = focusBench();
    t.book.set(knowledgeView(2, waysTo(3, 7)));
    t.show.begin(2);
    t.turn.advance(0.4);
    expect(t.focus.ways.value?.ways).toHaveLength(7);
    expect(t.focus.ways.value?.ways).toEqual(starWays(knowledgeView(2, waysTo(3, 7))));
  });
});

describe('guardFocus (BUG-003)', () => {
  const lone = (id: number, x: number): Star => ({
    ...knowledgeView(id, []).star,
    position: [x, 0, 0],
    visited: false,
  });

  it('a zoom toward the star shown stops short of it, not of the star stood at', () => {
    const store = new StarStore();
    store.put('sky', { stars: [lone(1, -300), lone(2, 300)], threads: [] });
    const at = signal<KnowledgeId | null>(2);
    const show = { at, view: signal<KnowledgeView | null>(null) };
    const journey = {
      standingAt: signal<KnowledgeId | null>(1),
      knowledge: signal(null),
      cameFrom: signal(null),
    };
    const focus = showFocus(show, { canonicalId: (id) => id }, { ...journey, ways: signal(null) });
    const rig = new CameraRig({ target: [300, 0, 0], distance: 222, yaw: 0, pitch: 0 });
    const framing = new Framing(rig);
    const nearest = closeUpNearest(rig.aspect);
    for (let i = 0; i < 400; i++) {
      framing.refresh(store, journey.standingAt.peek()); // the journey's own, every frame
      guardFocus(framing, store, focus);
      rig.dolly(3);
      rig.update(1 / 60);
      expect(Math.hypot(rig.eye.x - 300, rig.eye.y, rig.eye.z)).toBeGreaterThanOrEqual(nearest - 1e-6);
    }
    expect(journey.standingAt.value).toBe(1);
  });
});
