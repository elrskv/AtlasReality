// BUG-017 when something goes wrong around stars the service does not know: a knowledge that cannot be
// read, a flight whose answer was lost before the page's star, a page's star not learnt in time (the fake
// service: `pageTrailTesting.ts`).

import { describe, expect, it } from 'vitest';
import { A, B, OLD_A, P, pageTrail, Q, X } from './pageTrailTesting';

describe('around the page’s stars, when something goes wrong', () => {
  it('a star that could not be read on the way stays on the trail the author saw', async () => {
    const { service, journey, fly, back } = await pageTrail();
    await fly(A, P);
    service.knowledgeDown = true;
    await fly(B);
    expect(journey.standingAt.value).toBe(B);
    expect(journey.notice.value).toBe('flight-not-written');
    // The «Назад» was written, but A could not be read: the author is at P at once (the star before B on the
    // screen). The next «Назад» reads the trail first and stands where the service is: at A.
    expect(await back()).toBe(P);
    expect(await back()).toBe(A);
    service.knowledgeDown = false;
    expect(service.trail).toEqual([A]);
  });

  it('a flight that never reached the service is not behind the page’s star (clarification 10)', async () => {
    const { service, fly, back } = await pageTrail();
    await fly(X, A);
    service.next = 'drop';
    await fly(B);
    await fly(P);
    expect(await back()).toBe(A);
    expect(await back()).toBe(X);
    expect(service.trail).toEqual([X]);
  });

  it('a flight written with its answer lost is behind the page’s star, and «Назад» goes on by the trail', async () => {
    const { service, fly, back } = await pageTrail();
    await fly(X, A);
    service.next = 'lose';
    await fly(B);
    await fly(P);
    expect(await back()).toBe(B);
    expect(await back()).toBe(A);
    expect(await back()).toBe(X);
    expect(service.trail).toEqual([X]);
  });

  it('a page’s star the sky had not learnt is learnt from the flight’s own 404', async () => {
    const { service, journey, fly, back } = await pageTrail([P]);
    await fly(A, Q);
    expect(journey.standingAt.value).toBe(Q);
    expect(journey.notice.value).toBeNull();
    expect(journey.knowledge.value?.star.name).toBe('Q');
    expect(await back()).toBe(A);
    expect(service.trail).toEqual([A]);
  });

  it('a page’s star the sky had not learnt is learnt on a flight from another page’s star too', async () => {
    const { journey, fly } = await pageTrail([P]);
    await fly(A, P, Q);
    expect(journey.standingAt.value).toBe(Q);
    expect(journey.notice.value).toBeNull();
    expect(journey.knowledge.value?.star.name).toBe('Q');
  });

  it('a star never visited catches fire when flown to past the page’s star; a visited one does not again', async () => {
    const { stars, fly } = await pageTrail();
    await fly(A, P, B);
    expect(stars.get(B)?.kindled).toBe(true);
    // X burned before (visited on the author's sky).
    await fly(X);
    expect(stars.get(X)?.kindled).toBeUndefined();
    expect(stars.get(X)?.visited).toBe(true);
  });

  it('a star lit by a flight whose answer was lost is no first visit when flown to past the page’s star', async () => {
    const { service, journey, stars, fly } = await pageTrail();
    await fly(X);
    service.next = 'lose';
    await fly(B);
    expect(journey.notice.value).toBe('flight-not-written');
    const before = stars.get(B)?.kindled;
    await fly(P, B);
    expect(stars.get(B)?.kindled).toBe(before);
  });

  it('with nothing behind the first page’s star, «Назад» ends the steps: the next flight is written', async () => {
    const { service, journey, fly, back } = await pageTrail();
    service.next = 'drop';
    await fly(A);
    service.trailDown = true;
    await fly(P);
    service.trailDown = false;
    expect(await back()).toBe(P);
    expect(journey.cameFrom.value).toBeNull();
    await fly(B);
    expect(service.trail).toEqual([B]);
  });

  it('an old number past the page’s star does not set alight the star it was merged into, visited before', async () => {
    const { stars, fly } = await pageTrail();
    await fly(X, A, P);
    const before = stars.get(A)?.kindled;
    await fly(OLD_A);
    expect(stars.get(A)?.kindled).toBe(before);
  });

  it('after a flight that never reached the service, «Назад» waits at the page’s star until the trail is read', async () => {
    const { service, fly, back } = await pageTrail();
    await fly(X, A);
    service.next = 'drop';
    await fly(B);
    service.trailDown = true;
    await fly(P);
    // The trail cannot be read, the «Назад» is not confirmed: the author is at the star before P at once.
    expect(await back()).toBe(B);
    service.trailDown = false;
    // The trail is read now: the author is put where the service has them, and no stop is popped by that.
    expect(await back()).toBe(P);
    expect(await back()).toBe(A);
    expect(await back()).toBe(X);
    expect(service.trail).toEqual([X]);
  });

  it('a page’s star is shown by its name when the sky asks for it again', async () => {
    const { service } = await pageTrail();
    expect(await service.api.knowledge(P)).toMatchObject({ ok: true, value: { star: { id: P, name: 'P' } } });
  });

  it('a reading of the trail older than a flight does not move where the author is', async () => {
    const { service, journey, fly, back } = await pageTrail();
    await fly(X);
    service.slowTrail = true;
    const reading = service.api.trail();
    await fly(A);
    service.release();
    await reading;
    await fly(P);
    expect(journey.cameFrom.value).toBe(A);
    expect(await back()).toBe(A);
  });
});
