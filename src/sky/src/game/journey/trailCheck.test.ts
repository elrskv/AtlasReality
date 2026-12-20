import { describe, expect, it } from 'vitest';
import { fail, ok } from '../core/result';
import { arrival } from './journeyTesting';
import { began, checkAt, drew, lost, written } from './trailCheckTesting';

describe('TrailCheck', () => {
  it('has nothing to settle after a flight that was answered', async () => {
    const { check } = checkAt(1);
    await check.flight(2, began(1), drew, written);
    expect(check.unsettled).toBe(false);
    expect(await check.beforeBack(1, 2)).toBeNull();
  });

  it('is unsettled after a lost answer, and a refusal settles nothing', async () => {
    const { check } = checkAt(1);
    await check.flight(2, began(1), drew, lost);
    expect(check.unsettled).toBe(true);
    await check.flight(3, began(1), drew, () => Promise.resolve(fail('service', 'нет', 'not-found', 404)));
    expect(check.unsettled).toBe(false);
  });

  it('lets «Назад» go when the trail stands at the flight star and the author is there', async () => {
    const { check } = checkAt(2);
    await check.flight(2, began(1), drew, lost);
    expect(await check.beforeBack(1, 2)).toBeNull();
    expect(check.unsettled).toBe(false);
  });

  it('holds «Назад» when the trail stands at the stop before, and stays unsettled', async () => {
    const { check } = checkAt(1);
    await check.flight(2, began(1), drew, lost);
    const hold = await check.beforeBack(1, 2);
    expect(hold?.notice).toBe('flight-unwritten');
    expect(hold?.stand?.standingAt).toBe(1);
    expect(check.unsettled).toBe(true);
  });

  it('lets a second «Назад» go once the author stands at the stop before (nothing was written)', async () => {
    const { check } = checkAt(1);
    await check.flight(2, began(1), drew, lost);
    expect((await check.beforeBack(1, 2))?.notice).toBe('flight-unwritten');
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

  it('tells a «Назад» not written, not a lost connection, when the trail was read and stands where it began', async () => {
    const { check } = checkAt(4);
    check.backAnswered(fail('service', 'сбой', undefined, 500), 3, 4, began(4));
    const hold = await check.beforeBack(2, 3);
    expect(hold?.notice).toBe('back-unwritten');
    expect(hold?.stand?.standingAt).toBe(4);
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
    await check.flight(2, began(1), drew, lost);
    const hold = await check.beforeBack(1, 2);
    expect(hold?.notice).toBe('trail-elsewhere');
    expect(hold?.stand?.standingAt).toBe(9);
    expect(check.unsettled).toBe(false);
  });

  it('holds «Назад» without moving the author when the trail cannot be read', async () => {
    const { check } = checkAt('unreadable');
    await check.flight(2, began(1), drew, lost);
    const hold = await check.beforeBack(1, 2);
    expect(hold?.notice).toBe('back-failed');
    expect(hold?.stand).toBeNull();
    expect(check.unsettled).toBe(true);
  });

  it('sends no flight to the star the trail already stands at', async () => {
    const { check } = checkAt(2);
    await check.flight(2, began(1), drew, lost);
    let sent = 0;
    const result = await check.flight(2, began(1), drew, () => {
      sent += 1;
      return written();
    });
    expect(result).toBeNull();
    expect(sent).toBe(0);
  });
});
