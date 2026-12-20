import { describe, expect, it } from 'vitest';
import { fail } from '../core/result';
import { flush, starInfo } from '../core/testing';
import { began, checkAt, drew, lost } from './trailCheckTesting';

describe('TrailCheck: the saved sky says whether a flight not written is kept', () => {
  it('draws a star dim that the saved sky does not list (a way, in no route)', async () => {
    const { check, unvisited } = checkAt(1, { stars: [starInfo(1, 1, true)] });
    await check.flight(2, began(1), drew, lost);
    const hold = await check.beforeBack(1, 2);
    expect(unvisited).toEqual([2]);
    expect(hold?.notice).toBe('flight-unwritten');
    expect(hold?.undraw).toEqual({ star: 2, from: 1, drawn: drew });
  });

  it('keeps a star the saved sky lists as visited', async () => {
    const { check, unvisited } = checkAt(1, { stars: [starInfo(2, 2, true)] });
    await check.flight(2, began(1), drew, lost);
    await check.beforeBack(1, 2);
    expect(unvisited).toEqual([]);
  });

  it('changes nothing when the saved sky cannot be read', async () => {
    const { check, unvisited } = checkAt(1, { stars: 'unreadable' });
    await check.flight(2, began(1), drew, lost);
    const hold = await check.beforeBack(1, 2);
    expect(unvisited).toEqual([]);
    expect(hold?.notice).toBe('flight-unwritten');
  });

  it('takes nothing off the trail when the trail stands at a third star', async () => {
    const { check } = checkAt(9, { stars: [] });
    await check.flight(2, began(1), drew, lost);
    expect((await check.beforeBack(1, 2))?.undraw).toBeNull();
  });
});

describe('TrailCheck: a flight made while «Назад» waits is the latest wish', () => {
  it('changes nothing when it was made while the saved sky was read', async () => {
    let done = (): void => undefined;
    const wait = new Promise<void>((resolve) => (done = resolve));
    const { check, moves, unvisited } = checkAt(1, { stars: [], wait });
    await check.flight(2, began(1), drew, lost);
    const { move } = moves.back();
    const held = check.beforeBack(move, 2);
    await flush(); // the trail is read, and the saved sky is being asked
    moves.flight();
    done();
    const hold = await held;
    expect(hold?.stand).toBeNull();
    expect(hold?.notice).toBeNull();
    expect(unvisited).toEqual([]);
  });

  it('changes nothing when it was made while the trail was read', async () => {
    const { check, moves } = checkAt(1);
    await check.flight(2, began(1), drew, lost);
    const { move } = moves.back();
    const held = check.beforeBack(move, 2);
    moves.flight();
    const hold = await held;
    expect(hold?.stand).toBeNull();
    expect(hold?.notice).toBeNull();
  });
});

describe('TrailCheck: a write that lands late', () => {
  it('kindles the star an earlier «Назад» drew dim', async () => {
    const { check, kindled } = checkAt(2);
    await check.flight(2, began(1), drew, lost);
    const hold = await check.beforeBack(1, 3);
    expect(hold?.stand?.standingAt).toBe(2);
    expect(kindled).toEqual([2]);
  });
});

describe('TrailCheck: a «Назад» with no word when nothing was known of what is behind', () => {
  it('stands where the service is, when the «Назад» was written', async () => {
    const { check } = checkAt(3);
    check.backAnswered(fail('offline', 'нет связи'), null, 4, began(4));
    expect(check.unsettled).toBe(true);
    const hold = await check.beforeBack(2, 4);
    expect(hold?.stand?.standingAt).toBe(3);
    expect(hold?.notice).toBeNull();
    expect(check.unsettled).toBe(false);
  });

  it('is sent when the trail stands where the author does, the «Назад» was not written', async () => {
    const { check } = checkAt(4);
    check.backAnswered(fail('offline', 'нет связи'), null, 4, began(4));
    expect(await check.beforeBack(2, 4)).toBeNull();
    expect(check.unsettled).toBe(false);
  });

  it('holds with a failure notice, and stays unsettled, when the trail cannot be read', async () => {
    const { check } = checkAt('unreadable');
    check.backAnswered(fail('offline', 'нет связи'), null, 4, began(4));
    expect((await check.beforeBack(2, 4))?.notice).toBe('back-failed');
    expect(check.unsettled).toBe(true);
  });
});

describe('TrailCheck: the stop before a flight is where the service was when it was written', () => {
  it('takes it from the service trail, not from the screen at the click', async () => {
    const { check, moves } = checkAt(1);
    // A «Назад» answered meanwhile: the service stands at 1, the screen stood at 3 when the flight was pressed.
    moves.learned({ standingAt: 1, cameFrom: null });
    await check.flight(2, began(3), drew, lost);
    const hold = await check.beforeBack(1, 2);
    expect(hold?.notice).toBe('flight-unwritten');
    expect(hold?.stand?.standingAt).toBe(1);
  });

  it('takes it from the screen when no answer has told where the service is', async () => {
    const { check } = checkAt(3);
    await check.flight(2, began(3), drew, lost);
    expect((await check.beforeBack(1, 2))?.notice).toBe('flight-unwritten');
  });
});
