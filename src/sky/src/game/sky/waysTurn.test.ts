import { describe, expect, it, vi } from 'vitest';
import { WAYS_FADE_SECONDS, WAYS_GROW_SECONDS, WaysTurn } from './waysTurn';

describe('WaysTurn', () => {
  it('stands whole before and without a turn', () => {
    const turn = new WaysTurn();
    turn.advance(1);
    expect([turn.alpha, turn.grow, turn.turning, turn.fading]).toEqual([1, 1, false, false]);
  });

  it('fades the old ways over 0.4 s, swaps once, then grows the new ones over 0.8 s', () => {
    const turn = new WaysTurn();
    const swap = vi.fn(() => {
      // The new ways start from nothing at the swap.
      expect([turn.alpha, turn.grow]).toEqual([1, 0]);
    });
    turn.begin(swap);
    expect(turn.fading).toBe(true);
    turn.advance(WAYS_FADE_SECONDS / 2);
    expect(turn.alpha).toBeCloseTo(0.5);
    expect(turn.grow).toBe(1);
    expect(swap).not.toHaveBeenCalled();
    turn.advance(WAYS_FADE_SECONDS / 2);
    expect(swap).toHaveBeenCalledTimes(1);
    expect(turn.fading).toBe(false);
    expect(turn.alpha).toBe(1);
    expect(turn.grow).toBeCloseTo(0);
    turn.advance(WAYS_GROW_SECONDS / 2);
    expect(turn.grow).toBeCloseTo(0.5);
    expect(turn.turning).toBe(true);
    turn.advance(WAYS_GROW_SECONDS / 2);
    expect([turn.alpha, turn.grow, turn.turning]).toEqual([1, 1, false]);
    turn.advance(5);
    expect(swap).toHaveBeenCalledTimes(1);
  });

  it('a long frame swaps and carries on into the growth', () => {
    const turn = new WaysTurn();
    const swap = vi.fn();
    turn.begin(swap);
    turn.advance(WAYS_FADE_SECONDS + WAYS_GROW_SECONDS / 4);
    expect(swap).toHaveBeenCalledTimes(1);
    expect(turn.grow).toBeCloseTo(0.25);
    turn.advance(10);
    expect([turn.grow, turn.turning]).toEqual([1, false]);
  });

  it('cancel makes the ways whole at once and drops the swap', () => {
    const turn = new WaysTurn();
    const swap = vi.fn();
    turn.begin(swap);
    turn.advance(0.3);
    turn.cancel();
    expect([turn.alpha, turn.grow, turn.turning, turn.fading]).toEqual([1, 1, false, false]);
    turn.advance(2);
    expect(swap).not.toHaveBeenCalled();
  });

  it('cancel in the swap ends the turn without growth', () => {
    const turn = new WaysTurn();
    turn.begin(() => {
      turn.cancel();
    });
    turn.advance(WAYS_FADE_SECONDS + 0.1);
    expect([turn.alpha, turn.grow, turn.turning]).toEqual([1, 1, false]);
  });

  it('a new turn during a fade only swaps the callback: the ways go on fading, no jump back to full', () => {
    const turn = new WaysTurn();
    const first = vi.fn();
    const second = vi.fn();
    turn.begin(first);
    turn.advance(0.1);
    const faded = turn.alpha;
    turn.begin(second);
    expect(turn.alpha).toBe(faded);
    expect(turn.holds(second)).toBe(true);
    turn.advance(WAYS_FADE_SECONDS - 0.1);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('a new turn during growth starts over with a fade', () => {
    const turn = new WaysTurn();
    turn.begin(vi.fn());
    turn.advance(WAYS_FADE_SECONDS + 0.2);
    const grown = turn.grow;
    const again = vi.fn();
    turn.begin(again);
    // The ways still growing fade from the length they have: no jump to their whole length.
    expect([turn.alpha, turn.fading, turn.grow]).toEqual([1, true, grown]);
    turn.advance(WAYS_FADE_SECONDS);
    expect(again).toHaveBeenCalledTimes(1);
  });
});
