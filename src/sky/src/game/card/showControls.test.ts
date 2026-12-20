// «Назад», Escape and the empty sky end the show (criterion 13a, 13c; plan, showControls).

import { signal } from '@preact/signals-core';
import { describe, expect, it } from 'vitest';
import { bench } from './linksShowTesting';
import { showControls } from './showControls';
import type { Controls } from '../input/input';
import { knowledgeView, way } from '../core/testing';

function controlsBench(picked: number | null = null, threadAt: number | null = null) {
  const t = bench();
  const calls: string[] = [];
  const inner: Controls = {
    hold: () => calls.push('hold'),
    rotate: () => calls.push('rotate'),
    pan: () => calls.push('pan'),
    dolly: () => calls.push('dolly'),
    tap: (_x, _y, kind) => calls.push(`tap ${kind}`),
    hover: () => calls.push('hover'),
    unhover: () => calls.push('unhover'),
    openCard: () => calls.push('openCard'),
    mark: () => calls.push('mark'),
    doubleTap: () => {
      calls.push('doubleTap');
      return true;
    },
    back: () => calls.push('back'),
  };
  // The star under the pointer is what the test says it is at the moment of each question.
  const under = { picked };
  const hinted = signal<number | null>(null);
  const controls = showControls(
    inner,
    t.show,
    { pick: () => under.picked },
    { standingAt: t.standingAt, hinted },
    { at: () => threadAt },
  );
  return { ...t, calls, controls, under, hinted };
}

describe('showControls', () => {
  it('without a show every gesture is the old one', () => {
    const t = controlsBench();
    t.controls.back();
    t.controls.tap(5, 5, 'touch');
    expect(t.calls).toEqual(['back', 'tap touch']);
  });

  it('13a: «Назад» (and Escape) ends the show and goes no step back', () => {
    const t = controlsBench();
    t.show.begin(1);
    t.settle();
    t.controls.back();
    expect(t.calls).toEqual([]);
    expect(t.show.returning.value).toBe(true);
  });

  it('Escape and an empty tap end a show whose turn has not swapped yet; once it ended, «Назад» is the old one', () => {
    const t = controlsBench();
    t.show.begin(2);
    t.controls.back();
    expect(t.calls).toEqual([]);
    expect(t.show.active).toBe(false);
    t.controls.back();
    expect(t.calls).toEqual(['back']);
    t.show.begin(2);
    t.controls.tap(5, 5, 'mouse');
    expect(t.calls).toEqual(['back']);
    expect(t.show.active).toBe(false);
  });

  it('the click acts on what was under the pointer when it was let go, not on what is under it later', () => {
    const t = controlsBench(null);
    t.show.begin(2);
    t.settle();
    t.controls.mark(5, 5, 'mouse');
    t.under.picked = 5;
    t.controls.tap(5, 5, 'mouse');
    expect(t.show.active).toBe(false);
    const u = controlsBench(5);
    u.show.begin(2);
    u.settle();
    u.controls.mark(5, 5, 'mouse');
    u.under.picked = null;
    u.controls.tap(5, 5, 'mouse');
    expect(u.show.active).toBe(true);
    expect(u.calls).toEqual(['mark', 'tap mouse']);
  });

  it('a finger keeps its mark for the double tap, as the game controls do', () => {
    const t = controlsBench(5);
    t.show.begin(2);
    t.settle();
    t.controls.mark(5, 5, 'touch');
    t.under.picked = null;
    t.controls.tap(5, 5, 'touch');
    expect(t.show.active).toBe(true);
    expect(t.calls).toEqual(['mark', 'tap touch']);
  });

  it('a pen is not marked: a pen tap on the empty sky ends the show whatever a finger left marked', () => {
    const t = controlsBench(5);
    t.show.begin(2);
    t.settle();
    t.controls.mark(5, 5, 'touch');
    t.under.picked = null;
    t.controls.tap(5, 5, 'pen');
    expect(t.show.active).toBe(false);
    expect(t.calls).toEqual(['mark']);
  });

  it('a first pen tap on the star the author stands at only names it: the show stays', () => {
    const t = controlsBench(1);
    t.book.set(knowledgeView(2, [way(1, 'cause'), way(5, 'cause')]));
    t.show.begin(2);
    t.settle();
    t.controls.tap(5, 5, 'pen');
    expect(t.calls).toEqual(['tap pen']);
    expect(t.show.active).toBe(true);
  });

  it("a pen's second tap on the star the author stands at, once named, flies: the show ends", () => {
    const t = controlsBench(1);
    t.book.set(knowledgeView(2, [way(1, 'cause'), way(5, 'cause')]));
    t.show.begin(2);
    t.settle();
    t.controls.tap(5, 5, 'pen');
    expect(t.show.active).toBe(true);
    t.hinted.value = 1;
    t.controls.tap(5, 5, 'pen');
    expect(t.calls).toEqual(['tap pen', 'tap pen']);
    expect(t.show.active).toBe(false);
    expect(t.camera.log).not.toContain('restore');
  });

  it('a click on the star the author stands at, shown among the neighbours, ends the show', () => {
    const t = controlsBench(1);
    t.book.set(knowledgeView(2, [way(1, 'cause'), way(5, 'cause')]));
    t.show.begin(2);
    t.settle();
    expect(t.standingAt.value).toBe(1);
    t.controls.mark(5, 5, 'mouse');
    t.controls.tap(5, 5, 'mouse');
    expect(t.calls).toEqual(['mark', 'tap mouse']);
    expect(t.show.active).toBe(false);
    expect(t.show.at.value).toBeNull();
    expect(t.camera.log).not.toContain('restore');
  });

  it('13c: a tap on empty sky ends the show', () => {
    const t = controlsBench();
    t.show.begin(2);
    t.settle();
    t.controls.tap(5, 5, 'touch');
    expect(t.calls).toEqual([]);
    expect(t.show.returning.value).toBe(true);
  });

  it('a tap on a star, or a finger on a thread, goes on as it was', () => {
    const onStar = controlsBench(5);
    onStar.show.begin(2);
    onStar.settle();
    onStar.controls.tap(5, 5, 'mouse');
    expect(onStar.calls).toEqual(['tap mouse']);
    expect(onStar.show.at.value).toBe(2);
    const onThread = controlsBench(null, 6);
    onThread.show.begin(2);
    onThread.settle();
    onThread.controls.tap(5, 5, 'touch');
    expect(onThread.calls).toEqual(['tap touch']);
    expect(onThread.show.at.value).toBe(2);
  });

  it('a mouse never names a thread: a click beside a star on a thread is the empty sky', () => {
    const t = controlsBench(null, 6);
    t.show.begin(2);
    t.settle();
    t.controls.tap(5, 5, 'mouse');
    expect(t.calls).toEqual([]);
  });

  it('the other gestures are the old ones', () => {
    const t = controlsBench();
    t.show.begin(2);
    t.settle();
    t.controls.rotate(1, 1);
    t.controls.hover(1, 1);
    expect(t.calls).toEqual(['rotate', 'hover']);
  });
});
