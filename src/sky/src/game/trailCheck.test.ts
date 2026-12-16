import { describe, expect, it } from 'vitest';
import { CameraRig } from './camera';
import type { Before } from './flightMemory';
import { Framing } from './framing';
import { arrival } from './journeyTesting';
import type { Arrival, KnowledgeId } from './model';
import { Moves } from './moves';
import { fail, ok, type Result } from './result';
import { TrailCheck } from './trailCheck';
import { skyOrbit } from './views';

const began = (at: KnowledgeId | null): Before => ({
  at,
  came: null,
  spark: null,
  view: new Framing(new CameraRig(skyOrbit([]))).remember(),
  by: 0,
});

const lost = (): Promise<Result<Arrival>> => Promise.resolve(fail('offline', 'нет связи'));
const written = (): Promise<Result<Arrival>> => Promise.resolve(ok(arrival(2, 1)));

/** A check over a trail that stands at `at`; `null` — the trail cannot be read. */
const checkAt = (at: KnowledgeId | null | 'unreadable'): { check: TrailCheck; moves: Moves } => {
  const moves = new Moves();
  const trail = (): Promise<Result<{ standingAt: KnowledgeId | null; cameFrom: KnowledgeId | null }>> =>
    Promise.resolve(
      at === 'unreadable' ? fail('offline', 'нет связи') : ok({ standingAt: at, cameFrom: null }),
    );
  return { check: new TrailCheck({ trail }, moves), moves };
};

describe('TrailCheck', () => {
  it('has nothing to settle after a flight that was answered', async () => {
    const { check } = checkAt(1);
    await check.flight(2, began(1), written);
    expect(check.unsettled).toBe(false);
    expect(await check.beforeBack(1, 2)).toBeNull();
  });

  it('is unsettled after a lost answer, and a refusal settles nothing', async () => {
    const { check } = checkAt(1);
    await check.flight(2, began(1), lost);
    expect(check.unsettled).toBe(true);
    await check.flight(3, began(1), () => Promise.resolve(fail('service', 'нет', 'not-found', 404)));
    expect(check.unsettled).toBe(false);
  });

  it('lets «Назад» go when the trail stands at the flight star and the author is there', async () => {
    const { check } = checkAt(2);
    await check.flight(2, began(1), lost);
    expect(await check.beforeBack(1, 2)).toBeNull();
    expect(check.unsettled).toBe(false);
  });

  it('holds «Назад» when the trail stands at the stop before, and stays unsettled', async () => {
    const { check } = checkAt(1);
    await check.flight(2, began(1), lost);
    const hold = await check.beforeBack(1, 2);
    expect(hold?.notice).toBe('flight-not-written');
    expect(hold?.stand?.standingAt).toBe(1);
    expect(check.unsettled).toBe(true);
  });

  it('holds «Назад» with a failure notice when the trail stands at a third star, and settles', async () => {
    const { check } = checkAt(9);
    await check.flight(2, began(1), lost);
    const hold = await check.beforeBack(1, 2);
    expect(hold?.notice).toBe('back-failed');
    expect(hold?.stand?.standingAt).toBe(9);
    expect(check.unsettled).toBe(false);
  });

  it('holds «Назад» without moving the author when the trail cannot be read', async () => {
    const { check } = checkAt('unreadable');
    await check.flight(2, began(1), lost);
    const hold = await check.beforeBack(1, 2);
    expect(hold?.notice).toBe('back-failed');
    expect(hold?.stand).toBeNull();
    expect(check.unsettled).toBe(true);
  });

  it('sends no flight to the star the trail already stands at', async () => {
    const { check } = checkAt(2);
    await check.flight(2, began(1), lost);
    let sent = 0;
    const result = await check.flight(2, began(1), () => {
      sent += 1;
      return written();
    });
    expect(result).toBeNull();
    expect(sent).toBe(0);
  });
});
