import { describe, expect, it } from 'vitest';
import { aiWait, sceneRoute } from './stubScenes.ts';
import { StubService } from './stubService.ts';
import { QUESTIONS } from './universe.ts';

/** A list under `key` of a reply body, as it came: the body is `unknown`. */
const listOf = (body: unknown, key: string): unknown[] => {
  if (typeof body !== 'object' || body === null || !(key in body)) return [];
  const value: unknown = Reflect.get(body, key);
  return Array.isArray(value) ? value.map((item: unknown) => item) : [];
};

const numbersOf = (list: readonly unknown[], key: string): number[] =>
  list.flatMap((item) => {
    const value: unknown = typeof item === 'object' && item !== null ? Reflect.get(item, key) : undefined;
    return typeof value === 'number' ? [value] : [];
  });

const ask = (service: StubService, question: string): number[] => {
  const reply = service.ask(question, false);
  expect(reply.status).toBe(200);
  return numbersOf(listOf(reply.body, 'route'), 'knowledgeId');
};

const wait = (query: string): ReturnType<typeof aiWait> => aiWait(new URLSearchParams(query));

describe('the delay of the answer (the `delay` parameter of the page)', () => {
  it('is the usual 2.5 s without the parameter or with an unknown value', () => {
    expect(wait('')).toEqual({ ms: 2_500, fails: false });
    expect(wait('delay=banana')).toEqual({ ms: 2_500, fails: false });
  });

  it('takes 0, 3 and 15 seconds, and fails after 3 or 15', () => {
    expect(wait('delay=0')).toEqual({ ms: 0, fails: false });
    expect(wait('delay=3')).toEqual({ ms: 3_000, fails: false });
    expect(wait('delay=15')).toEqual({ ms: 15_000, fails: false });
    expect(wait('delay=error')).toEqual({ ms: 3_000, fails: true });
    expect(wait('delay=error15')).toEqual({ ms: 15_000, fails: true });
  });
});

describe('the scenes of routes', () => {
  it('leaves a plain question to the drawn route', () => {
    expect(sceneRoute('Почему небо голубое?')).toBeUndefined();
    expect(ask(new StubService(), 'Что-то новое?')).toHaveLength(5);
  });

  it('gives a route of 12 steps', () => {
    const route = ask(new StubService(), 'Покажи сцена-12');
    expect(route).toHaveLength(12);
    expect(new Set(route).size).toBe(12);
  });

  it('passes through a visited star', () => {
    const service = new StubService();
    const route = ask(service, 'сцена-посещена');
    const stars = listOf(service.sky().body, 'stars');
    const visitedStars = stars.filter(
      (star) => typeof star === 'object' && Reflect.get(star ?? {}, 'visited') === true,
    );
    const visited = new Set(numbersOf(visitedStars, 'id'));
    expect(route.some((id) => visited.has(id))).toBe(true);
    expect(route.some((id) => !visited.has(id))).toBe(true);
  });

  it('passes through stars of earlier constellations', () => {
    const route = ask(new StubService(), 'сцена-прежнее');
    const earlier = (index: number): boolean => route.some((id) => QUESTIONS[index]?.route.includes(id));
    expect(earlier(0)).toBe(true);
    expect(earlier(1)).toBe(true);
  });

  it('puts one step on two routes: A-B-C and A-B-D', () => {
    const service = new StubService();
    const first = ask(service, 'сцена-общая-1');
    const second = ask(service, 'сцена-общая-2');
    expect(first.slice(0, 2)).toEqual(second.slice(0, 2));
    expect(first[2]).not.toBe(second[2]);
    const withStep = listOf(service.sky().body, 'constellations').filter((c) =>
      numbersOf(
        listOf(c, 'steps').map((id) => ({ id })),
        'id',
      ).includes(first[0] ?? -1),
    );
    expect(withStep).toHaveLength(2);
  });
});

describe('the AI failing by ?delay=error', () => {
  it('still gives a written send back, and 422 to its number reused for another text', () => {
    const service = new StubService();
    expect(service.ask('Что такое свет?', false, 'k1').status).toBe(200);
    service.failingAi.add('k1');
    expect(service.ask('Что такое свет?', false, 'k1').status).toBe(200);
    expect(service.ask('Что такое тьма?', false, 'k1').status).toBe(422);
  });

  it('fails a new send where the AI would answer', () => {
    const service = new StubService();
    service.failingAi.add('k2');
    expect(service.ask('Что такое свет?', false, 'k2').status).toBe(502);
    service.failingAi.delete('k2');
    expect(service.ask('Что такое свет?', false, 'k2').status).toBe(200);
  });
});
