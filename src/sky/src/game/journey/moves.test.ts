import { describe, expect, it } from 'vitest';
import type { Before } from './flightMemory';
import type { ViewMemory } from '../camera/framing';
import { arrival } from './journeyTesting';
import { Moves } from './moves';
import type { Arrival } from '../core/model';
import { fail, isRefusal, ok, type Result } from '../core/result';

const offline: Result<Arrival> = fail('offline', 'нет связи');
const refusal: Result<Arrival> = fail('service', 'нет', 'not-found', 404);
const nothing: Result<Arrival> = fail('service', 'Позади ничего нет', 'nothing-behind', 409);

describe('Moves', () => {
  it('knows nothing is behind after the trail or a «Назад» said so, until a flight', () => {
    const moves = new Moves();
    moves.learned({ standingAt: 1, cameFrom: null });
    expect(moves.nothingBehind).toBe(true);
    moves.flight();
    expect(moves.nothingBehind).toBe(false);
    moves.backAnswered(nothing, moves.back().move);
    expect(moves.nothingBehind).toBe(true);
  });

  it('takes an earlier «Назад» answered after a flight as the service has it then', () => {
    const moves = new Moves();
    const { move } = moves.back();
    moves.flight();
    moves.backAnswered(ok(arrival(1, null)), move);
    moves.flightAnswered(ok(arrival(3, 1)));
    expect(moves.nothingBehind).toBe(false);
    expect(moves.serviceTrail).toEqual({ standingAt: 3, cameFrom: 1 });
  });

  it('knows nothing is behind after the first flight of an empty trail, not after a later one', () => {
    const moves = new Moves();
    moves.learned({ standingAt: null, cameFrom: null });
    const first = moves.flight();
    moves.flightAnswered(ok(arrival(1, null)), first);
    expect(moves.nothingBehind).toBe(true);
    const second = moves.flight();
    moves.flightAnswered(ok(arrival(2, 1)), second);
    expect(moves.nothingBehind).toBe(false);
  });

  it('knows nothing is behind when the first flight was refused or lost and the next was written from nowhere', () => {
    for (const first of [refusal, offline]) {
      const moves = new Moves();
      moves.learned({ standingAt: null, cameFrom: null });
      const a = moves.flight();
      moves.flightAnswered(first, a);
      if (!first.ok && isRefusal(first.error)) moves.refuse(a);
      const b = moves.flight();
      moves.flightAnswered(ok(arrival(2, null)), b);
      expect(moves.nothingBehind).toBe(true);
    }
  });

  it('gives back «nothing behind» when the first flight is answered late and the next one is refused', () => {
    const moves = new Moves();
    moves.learned({ standingAt: null, cameFrom: null });
    const a = moves.flight();
    const b = moves.flight();
    moves.flightAnswered(ok(arrival(1, null)), a);
    moves.flightAnswered(refusal, b);
    moves.refuse(b);
    expect(moves.nothingBehind).toBe(true);
  });

  it('after a flight with no word from the service no longer knows that nothing is behind', () => {
    const moves = new Moves();
    moves.learned({ standingAt: 1, cameFrom: null });
    const lost = moves.flight();
    moves.flightAnswered(offline);
    moves.refuse(lost);
    expect(moves.nothingBehind).toBe(false);
  });

  it('keeps what it knew of nothing behind through a «Назад» with no word from the service', () => {
    const moves = new Moves();
    moves.learned({ standingAt: 1, cameFrom: null });
    moves.backAnswered(offline, moves.back().move);
    expect(moves.nothingBehind).toBe(true);
    expect(moves.serviceTrail).toBeNull();
  });

  it('keeps where the service is through a refusal, and forgets it on a lost answer', () => {
    const moves = new Moves();
    moves.flightAnswered(ok(arrival(2, 1)));
    const refused: Result<Arrival> = fail('service', 'нет', 'not-found', 404);
    moves.flightAnswered(refused);
    expect(moves.serviceTrail).toEqual({ standingAt: 2, cameFrom: 1 });
    moves.flightAnswered(offline);
    expect(moves.serviceTrail).toBeNull();
  });

  it('lets a «Назад» stand in for a refused flight once', () => {
    const moves = new Moves();
    const flight = moves.flight();
    const { on } = moves.back();
    moves.refuse(flight);
    expect(moves.takeRefused(on)).toBe(true);
    expect(moves.takeRefused(on)).toBe(false);
  });

  it('does not give nothing behind back past a written flight', () => {
    const moves = new Moves();
    const { move } = moves.back();
    moves.flight();
    const refused = moves.flight();
    moves.backAnswered(nothing, move);
    moves.flightAnswered(ok(arrival(2, 1)));
    moves.refuse(refused);
    expect(moves.nothingBehind).toBe(false);
  });

  it('keeps nothing behind through a refused flight', () => {
    const moves = new Moves();
    moves.learned({ standingAt: 1, cameFrom: null });
    moves.refuse(moves.flight());
    expect(moves.nothingBehind).toBe(true);
  });

  it('finds where a chain of refused flights began, also around a ring', () => {
    const moves = new Moves();
    const view: ViewMemory = {
      orbit: { target: [0, 0, 0], distance: 1, yaw: 0, pitch: 0 },
      aim: { level: 'star', distance: 1 },
    };
    const from = (at: number, by: number): Before => ({ at, came: null, spark: null, view, by });
    // A to B (1), B to A (2), A to C (3): the first two refused and flown on from.
    moves.passOver(1, from(1, 0));
    moves.passOver(2, from(2, 1));
    expect(moves.origin(from(1, 2)).at).toBe(1);
    expect(moves.origin(from(1, 2)).by).toBe(0);
  });
});
