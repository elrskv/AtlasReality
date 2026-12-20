// BUG-017, criterion 6 over stars the service does not know: «Назад» walks the trail the author saw. From
// the first flight to such a star until «Назад» comes back past it, nothing is written to the service: its
// trail waits where the author left it (the fake service: `pageTrailTesting.ts`).

import { beforeEach, describe, expect, it } from 'vitest';
import type { Journey } from './journey';
import type { KnowledgeId } from '../core/model';
import { A, B, C, OLD_A, P, pageTrail, X, type FakeService } from './pageTrailTesting';

let service: FakeService;
let journey: Journey;
let fly: (...stars: KnowledgeId[]) => Promise<void>;
let back: () => Promise<KnowledgeId | null>;

beforeEach(async () => {
  ({ service, journey, fly, back } = await pageTrail());
});

describe('«Назад» over stars the service does not know (BUG-017)', () => {
  it('writes nothing to the service from the page’s star until «Назад» comes back past it', async () => {
    await fly(X, A, P, B, C);
    expect(service.trail).toEqual([X, A]);
    expect(journey.cameFrom.value).toBe(B);
    expect(await back()).toBe(B);
    expect(await back()).toBe(P);
    expect(await back()).toBe(A);
    expect(service.trail).toEqual([X, A]);
    expect(service.backs).toBe(0);
    // Past the page's star, «Назад» is the service's again.
    expect(await back()).toBe(X);
    expect(service.trail).toEqual([X]);
  });

  it('back from a star flown to again from the page goes back to the page’s star', async () => {
    await fly(X, A, P, A);
    expect(journey.cameFrom.value).toBe(P);
    expect(await back()).toBe(P);
    expect(await back()).toBe(A);
    expect(await back()).toBe(X);
    expect(service.trail).toEqual([X]);
  });

  it('a star flown to again later keeps the star the author really came from', async () => {
    await fly(A, P, B, C, B);
    expect(journey.cameFrom.value).toBe(C);
    expect(await back()).toBe(C);
    expect(await back()).toBe(B);
    expect(await back()).toBe(P);
    expect(await back()).toBe(A);
    expect(service.trail).toEqual([A]);
  });

  it('a flight to an old number lands on the knowledge it was merged into', async () => {
    await fly(X, A, P, OLD_A);
    expect(journey.standingAt.value).toBe(A);
    expect(await back()).toBe(P);
    expect(await back()).toBe(A);
    expect(await back()).toBe(X);
  });

  it('with nothing before the page’s star, «Назад» comes back to it and no further', async () => {
    await fly(P, B);
    expect(await back()).toBe(P);
    expect(journey.cameFrom.value).toBeNull();
    expect(service.trail).toEqual([]);
    // There «Назад» goes no further, and the steps end: the next flight is written.
    await fly(A);
    expect(service.trail).toEqual([A]);
  });

  it('from nowhere, with «Назад» pressed at the page’s star, the steps end once «Назад» is back there', async () => {
    await fly(P);
    // The game asks the trail nothing: the flight said nothing is behind.
    expect(await back()).toBe(P);
    await fly(B);
    expect(service.trail).toEqual([]);
    expect(await back()).toBe(P);
    await fly(A);
    expect(service.trail).toEqual([A]);
  });
});
