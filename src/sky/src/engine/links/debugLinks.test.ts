import { signal } from '@preact/signals-core';
import { describe, expect, it } from 'vitest';
import { LinkGlow } from '../../game/sky/linkGlow';
import type { Link, LinkSet } from '../../game/sky/linkSet';
import { exposeLinks } from './debugLinks';
import { LINK, ROUTE_COLOUR } from '../core/look';

const link = (over: Partial<Link>): Link => ({
  kind: 'way',
  from: 1,
  to: 2,
  fromAt: [0, 0, 0],
  toAt: [0, 0, 10],
  neighbour: 2,
  generality: null,
  place: 0,
  flowFrom: 0,
  flowTo: 10,
  phase: 0,
  ...over,
});

const set: LinkSet = {
  links: [
    link({ kind: 'route', from: 1, to: 5, neighbour: null, place: -1 }),
    link({ to: 2, neighbour: 2, generality: null, place: 0 }),
    link({ to: 3, neighbour: 3, generality: 40, place: 1 }),
    link({ kind: 'trail', from: 7, to: 1, neighbour: 1, generality: 9, place: -1 }),
  ],
  crowded: true,
  places: new Map([
    [2, 0],
    [3, 1],
  ]),
};

describe('the links as drawn, for the tester (criteria 8, 9)', () => {
  it('are read from the page with ?debug: kinds, colours, whether the neighbour is loaded, the glow', () => {
    const glow = new LinkGlow();
    glow.aim(3);
    glow.advance(1);
    const page: Record<string, unknown> = {};
    const read = exposeLinks({ set: signal(set), glow }, '?debug', page);
    expect(page['atlasLinks']).toBe(read);
    const seen = read?.();
    expect(seen?.crowded).toBe(true);
    expect(seen?.routes).toEqual([{ from: 1, to: 5, colour: [...ROUTE_COLOUR] }]);
    expect(seen?.ways.map((w) => [w.to, w.loaded])).toEqual([
      [2, false],
      [3, true],
    ]);
    expect(seen?.ways[0]?.colour).toEqual([...LINK.neutral]);
    expect(seen?.trail).toBe(1);
    expect(seen?.glow.lit).toEqual({ to: 3, light: 1 });
  });

  it('are not there without ?debug', () => {
    const page: Record<string, unknown> = {};
    expect(exposeLinks({ set: signal(set), glow: new LinkGlow() }, '?dry', page)).toBeNull();
    expect(page['atlasLinks']).toBeUndefined();
  });
});
