import { describe, expect, it } from 'vitest';
import { CameraRig } from './camera';
import type { Before } from './flightMemory';
import { Framing } from './framing';
import { arrival } from './journeyTesting';
import type { Arrival, KnowledgeId, SkySnapshot } from './model';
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
  const sky = (): Promise<Result<SkySnapshot>> => Promise.resolve(fail('offline', 'нет связи'));
  return {
    check: new TrailCheck({ trail, sky }, moves, { unvisit: () => undefined, answered: () => undefined }),
    moves,
  };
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

  it('lets a second «Назад» go once the author stands at the stop before (nothing was written)', async () => {
    const { check } = checkAt(1);
    await check.flight(2, began(1), lost);
    expect((await check.beforeBack(1, 2))?.notice).toBe('flight-not-written');
    expect(await check.beforeBack(2, 1)).toBeNull();
    expect(check.unsettled).toBe(false);
    expect(await check.beforeBack(3, 1)).toBeNull();
  });

  it('treats a «Назад» with no word like a flight with none', async () => {
    const { check } = checkAt(3);
    check.backAnswered(fail('offline', 'нет связи'), 3, 4, began(4));
    expect(check.unsettled).toBe(true);
    // The trail stands at the target: the «Назад» was written, and the author is put there.
    const hold = await check.beforeBack(2, 4);
    expect(hold?.stand?.standingAt).toBe(3);
    expect(check.unsettled).toBe(false);
  });

  it('does not settle a «Назад» the service refused or found nothing behind', () => {
    const { check } = checkAt(3);
    check.backAnswered(fail('service', 'нет', 'conflict', 409), 3, 4, began(4));
    check.backAnswered(fail('service', '', 'nothing-behind'), null, 4, began(4));
    check.backAnswered(ok(arrival(3, 1)), 3, 4, began(4));
    expect(check.unsettled).toBe(false);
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
