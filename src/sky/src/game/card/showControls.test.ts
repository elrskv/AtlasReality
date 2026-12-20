// «Назад», Escape and the empty sky end the show (criterion 13a, 13c; plan, showControls).

import { describe, expect, it } from 'vitest';
import { bench } from './linksShowTesting';
import { showControls } from './showControls';
import type { Controls } from '../input/input';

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
  const controls = showControls(inner, t.show, { pick: () => picked }, { at: () => threadAt });
  return { ...t, calls, controls };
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
