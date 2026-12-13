// BUG-017, criterion 6 over stars the service does not know: «Назад» walks the trail the author saw, and
// the service's trail stays in step with it (the fake service: `pageTrailTesting.ts`).

import { beforeEach, describe, expect, it } from 'vitest';
import type { Journey } from './journey';
import type { KnowledgeId } from './model';
import { A, B, C, OLD_A, P, pageTrail, X, type FakeService } from './pageTrailTesting';

let service: FakeService;
let journey: Journey;
let fly: (...stars: KnowledgeId[]) => Promise<void>;
let back: () => Promise<KnowledgeId | null>;

beforeEach(async () => {
  ({ service, journey, fly, back } = await pageTrail());
});

describe('«Назад» over stars the service does not know (BUG-017)', () => {
  it('back from a star flown to again from the page: the service, standing there already, is not moved', async () => {
    await fly(X, A, P, A);
    expect(journey.cameFrom.value).toBe(P);
    expect(await back()).toBe(P);
    expect(service.trail).toEqual([X, A]);
    expect(await back()).toBe(A);
    expect(await back()).toBe(X);
    expect(service.trail).toEqual([X]);
  });

  it('a star flown to again later keeps the star the author really came from', async () => {
    await fly(A, P, B, C, B);
    expect(journey.cameFrom.value).toBe(C);
    expect(await back()).toBe(C);
    expect(service.trail).toEqual([A, B, C]);
    expect(await back()).toBe(B);
    expect(await back()).toBe(P);
    expect(service.trail).toEqual([A]);
    expect(await back()).toBe(A);
  });

  it('a flight to an old number of the star the service stands at adds nothing there', async () => {
    await fly(X, A, P, OLD_A);
    expect(journey.standingAt.value).toBe(A);
    expect(await back()).toBe(P);
    expect(service.trail).toEqual([X, A]);
    expect(await back()).toBe(A);
    expect(await back()).toBe(X);
  });

  it('back from the service’s only star returns to the page’s star before it', async () => {
    await fly(P, B);
    expect(service.trail).toEqual([B]);
    expect(await back()).toBe(P);
    expect(journey.cameFrom.value).toBeNull();
    // The service still has the author at B: a flight there from P adds nothing.
    await fly(B);
    expect(await back()).toBe(P);
    expect(service.trail).toEqual([B]);
  });
});
