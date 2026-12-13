// BUG-017 with writes that went wrong (F001, clarification 10): a write that may have been done — its answer
// lost, or the service failed after saving — is settled by reading the service's trail before the next
// write, over stars the service does not know (the fake service: `pageTrailTesting.ts`).

import { beforeEach, describe, expect, it } from 'vitest';
import type { Journey } from './journey';
import type { KnowledgeId } from './model';
import { A, B, C, P, pageTrail, X, type FakeService } from './pageTrailTesting';

let service: FakeService;
let journey: Journey;
let fly: (...stars: KnowledgeId[]) => Promise<void>;
let back: () => Promise<KnowledgeId | null>;

beforeEach(async () => {
  ({ service, journey, fly, back } = await pageTrail());
});

describe('a write over the page’s stars that may have been done', () => {
  it('a «Назад» the service did but whose answer was lost is not asked of it again', async () => {
    await fly(X, A, P, B);
    service.next = 'lose';
    expect(await back()).toBe(B);
    expect(journey.notice.value).toBe('back-failed');
    expect(service.trail).toEqual([X, A]);
    expect(await back()).toBe(P);
    expect(service.backs).toBe(1);
    expect(await back()).toBe(A);
    expect(await back()).toBe(X);
    expect(service.trail).toEqual([X]);
  });

  it('a «Назад» the service saved before it failed (500) is not asked of it again', async () => {
    await fly(X, A, P, B);
    service.next = 'fail500';
    expect(await back()).toBe(B);
    expect(service.trail).toEqual([X, A]);
    expect(await back()).toBe(P);
    expect(service.backs).toBe(1);
    expect(await back()).toBe(A);
    expect(service.trail).toEqual([X, A]);
  });

  it('a flight the service wrote but whose answer was lost is taken back from the service', async () => {
    await fly(X, A, P);
    service.next = 'lose';
    await fly(B);
    expect(journey.standingAt.value).toBe(B);
    expect(service.trail).toEqual([X, A, B]);
    expect(await back()).toBe(P);
    expect(service.trail).toEqual([X, A]);
    expect(await back()).toBe(A);
  });

  it('a flight that never reached the service is not on the trail: the next goes on from the page’s star', async () => {
    await fly(A, P);
    service.next = 'drop';
    await fly(B);
    expect(service.trail).toEqual([A]);
    await fly(C);
    expect(journey.cameFrom.value).toBe(P);
    expect(await back()).toBe(P);
    expect(service.trail).toEqual([A]);
  });

  it('where the author stood when the trail could not be read is read before the next write', async () => {
    await fly(X, A);
    service.next = 'drop';
    await fly(B);
    service.trailDown = true;
    await fly(P);
    expect(journey.standingAt.value).toBe(P);
    service.trailDown = false;
    await fly(A);
    expect(service.trail).toEqual([X, A]);
    expect(await back()).toBe(P);
    expect(service.trail).toEqual([X, A]);
  });
});
