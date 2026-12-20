import { describe, expect, it } from 'vitest';
import type { Link, LinkSet } from '../../game/sky/linkSet';
import { EmergenceBook, NO_EMERGE } from '../core/emergence';
import { LINK, ROUTE_COLOUR } from '../core/look';
import { linkColour, RibbonBuffer, RibbonBuffers } from './ribbonBuffers';
import { RIBBON_ATTRIBUTE } from './ribbonBuffers';
import { starColour } from '../core/starColour';

function make(over: Partial<Link> & Pick<Link, 'kind'>): Link {
  return {
    from: 1,
    to: 2,
    fromAt: [0, 0, 0],
    toAt: [10, 0, 0],
    neighbour: over.kind === 'route' ? null : 2,
    generality: over.kind === 'route' ? null : 100,
    place: -1,
    flowFrom: 0,
    flowTo: 10,
    phase: 0.25,
    ...over,
  };
}

const way = (id: number, over: Partial<Link> = {}): Link =>
  make({ kind: 'way', to: id, neighbour: id, place: id, phase: (id * 0.1) % 1, ...over });

const set = (links: Link[]): LinkSet => ({ links, crowded: false, places: new Map() });

describe('RibbonBuffer', () => {
  it('has four vertices and six indices per link', () => {
    const buffer = new RibbonBuffer(['way']);
    buffer.write([way(2), way(3), way(4)]);
    expect(buffer.count).toBe(3);
    expect(buffer.vertexCount).toBe(12);
    expect(buffer.indexCount).toBe(18);
  });

  it('makes two triangles of a quad, each link on its own four vertices', () => {
    const buffer = new RibbonBuffer(['way']);
    buffer.write([way(2), way(3)]);
    expect(Array.from(buffer.arrays.index.slice(0, 12))).toEqual([0, 1, 2, 2, 1, 3, 4, 5, 6, 6, 5, 7]);
  });

  it('writes the ends, the shape and the flow of the four vertices as the nodes read them', () => {
    const buffer = new RibbonBuffer(['way']);
    buffer.write([way(7, { fromAt: [1, 2, 3], toAt: [4, 5, 6], flowFrom: 2, flowTo: 9, phase: 0.5 })]);
    const a = buffer.arrays;
    expect(Array.from(a.position.slice(0, 12))).toEqual([1, 2, 3, 1, 2, 3, 4, 5, 6, 4, 5, 6]);
    for (let v = 0; v < 4; v++) {
      expect(Array.from(a.from.slice(v * 3, v * 3 + 3))).toEqual([1, 2, 3]);
      expect(Array.from(a.to.slice(v * 3, v * 3 + 3))).toEqual([4, 5, 6]);
    }
    const shape = Array.from(a.shape.slice(0, 16));
    expect([shape[0], shape[4], shape[8], shape[12]]).toEqual([0, 0, 1, 1]);
    expect([shape[1], shape[5], shape[9], shape[13]]).toEqual([-1, 1, -1, 1]);
    expect([shape[2], shape[6], shape[10], shape[14]]).toEqual([7, 7, 7, 7]);
    expect([shape[3], shape[7], shape[11], shape[15]]).toEqual([0, 0, 0, 0]);
    expect(Array.from(a.flow.slice(0, 8))).toEqual([2, 0.5, 2, 0.5, 9, 0.5, 9, 0.5]);
  });

  it('marks a route without a slot and a trail still', () => {
    const route = new RibbonBuffer(['route']);
    route.write([make({ kind: 'route' })]);
    expect(route.arrays.shape[2]).toBe(-1);
    expect(route.arrays.shape[3]).toBe(0);
    const trail = new RibbonBuffer(['trail']);
    trail.write([make({ kind: 'trail' })]);
    expect(trail.arrays.shape[2]).toBe(-1);
    expect(trail.arrays.shape[3]).toBe(1);
  });

  it('takes only its own kinds of link', () => {
    const buffer = new RibbonBuffer(['way', 'trail']);
    buffer.write([make({ kind: 'route' }), way(2), make({ kind: 'trail' })]);
    expect(buffer.count).toBe(2);
  });

  it('grows by doubling and does not reallocate while the set fits', () => {
    const buffer = new RibbonBuffer(['way'], 4);
    expect(buffer.write([way(2), way(3), way(4)])).toBe(false);
    const first = buffer.arrays;
    expect(buffer.write([way(2), way(3), way(4), way(5)])).toBe(false);
    expect(buffer.arrays).toBe(first);
    expect(buffer.write([way(2), way(3), way(4), way(5), way(6)])).toBe(true);
    expect(buffer.capacity).toBe(8);
    const many = Array.from({ length: 30 }, (_, i) => way(i + 2));
    buffer.write(many);
    expect(buffer.capacity).toBe(32);
    expect(buffer.count).toBe(30);
    expect(buffer.arrays.index[6 * 29 + 5]).toBe(4 * 29 + 3);
  });

  it('gives the same phase to the same knowledge', () => {
    const a = new RibbonBuffer(['way']);
    const b = new RibbonBuffer(['way']);
    a.write([way(5)]);
    b.write([way(9), way(5)]);
    expect(a.arrays.flow[1]).toBe(b.arrays.flow[1 + 8]);
  });
});

describe('linkColour', () => {
  it('colours a route with ROUTE_COLOUR whatever its generality', () => {
    expect(linkColour(make({ kind: 'route', generality: 5000 }))).toEqual(ROUTE_COLOUR);
  });

  it('colours a way with the star colour of its neighbour mixed with white', () => {
    const star = starColour(500);
    const expected = star.map((c) => c + (1 - c) * LINK.wayWhite);
    const got = linkColour(way(2, { generality: 500 }));
    got.forEach((c, i) => {
      expect(c).toBeCloseTo(expected[i] ?? NaN, 6);
    });
  });

  it('colours a trail like a way', () => {
    expect(linkColour(make({ kind: 'trail', generality: 3 }))).toEqual(linkColour(way(2, { generality: 3 })));
  });

  it('uses the neutral colour when the generality is not known', () => {
    expect(linkColour(way(2, { generality: null }))).toEqual(LINK.neutral);
    expect(linkColour(make({ kind: 'trail', generality: null }))).toEqual(LINK.neutral);
  });

  it('writes the colour to every vertex of the link', () => {
    const buffer = new RibbonBuffer(['way']);
    buffer.write([way(2, { generality: null })]);
    for (let v = 0; v < 4; v++) {
      expect(Array.from(buffer.arrays.colour.slice(v * 3, v * 3 + 3))).toEqual(
        Array.from(new Float32Array(LINK.neutral)),
      );
    }
  });
});

describe('RibbonBuffers', () => {
  it('splits a set into the routes and the ways with the trail', () => {
    const buffers = new RibbonBuffers();
    buffers.write(set([make({ kind: 'route' }), way(2), make({ kind: 'trail' }), way(3)]));
    expect(buffers.routes.count).toBe(1);
    expect(buffers.ways.count).toBe(3);
  });

  it('names its attributes as the nodes read them', () => {
    const buffers = new RibbonBuffers();
    expect(Object.keys(buffers.routes.layout)).toEqual([
      'position',
      RIBBON_ATTRIBUTE.from,
      RIBBON_ATTRIBUTE.to,
      RIBBON_ATTRIBUTE.shape,
      RIBBON_ATTRIBUTE.flow,
      RIBBON_ATTRIBUTE.colour,
      RIBBON_ATTRIBUTE.emerge,
    ]);
    expect(buffers.routes.layout[RIBBON_ATTRIBUTE.shape]).toBe(4);
    expect(buffers.routes.layout[RIBBON_ATTRIBUTE.flow]).toBe(2);
    expect(buffers.routes.layout[RIBBON_ATTRIBUTE.colour]).toBe(3);
    expect(buffers.routes.layout[RIBBON_ATTRIBUTE.emerge]).toBe(1);
  });
});

describe('the moments threads come out of the fog', () => {
  const route = (from: number, to: number): Link => make({ kind: 'route', from, to });
  const emergeOf = (buffer: RibbonBuffer, link: number): number[] =>
    Array.from(buffer.arrays.emerge.slice(link * 4, link * 4 + 4));

  it('writes the moment of each route step to its four vertices, once, from the book', () => {
    const book = new EmergenceBook();
    book.advance(2);
    book.schedule({
      stars: [],
      threads: [
        { from: 2, to: 1, after: 1.5 },
        { from: 3, to: 4, after: 0.5 },
      ],
    });
    const buffer = new RibbonBuffer(['route']);
    buffer.write([route(1, 2), route(3, 4), route(5, 6)], book);
    expect(emergeOf(buffer, 0)).toEqual([3.5, 3.5, 3.5, 3.5]);
    expect(emergeOf(buffer, 1)).toEqual([2.5, 2.5, 2.5, 2.5]);
    expect(emergeOf(buffer, 2)).toEqual(Array<number>(4).fill(NO_EMERGE));
  });

  it('leaves a step whole when no moment is given, and every way and trail whole always', () => {
    const book = new EmergenceBook();
    book.schedule({ stars: [], threads: [{ from: 1, to: 2, after: 1 }] });
    const routes = new RibbonBuffer(['route']);
    routes.write([route(1, 2)]);
    expect(emergeOf(routes, 0)).toEqual(Array<number>(4).fill(NO_EMERGE));
    const ways = new RibbonBuffer(['way', 'trail']);
    ways.write([way(2, { from: 1 }), make({ kind: 'trail', from: 1, to: 2 })], book);
    expect(emergeOf(ways, 0)).toEqual(Array<number>(4).fill(NO_EMERGE));
    expect(emergeOf(ways, 1)).toEqual(Array<number>(4).fill(NO_EMERGE));
  });

  it('does not allocate when the moments change: the same arrays are written again', () => {
    const book = new EmergenceBook();
    const buffer = new RibbonBuffer(['route']);
    buffer.write([route(1, 2)], book);
    const arrays = buffer.arrays;
    book.schedule({ stars: [], threads: [{ from: 1, to: 2, after: 1 }] });
    expect(buffer.write([route(1, 2)], book)).toBe(false);
    expect(buffer.arrays).toBe(arrays);
    expect(emergeOf(buffer, 0)[0]).toBe(1);
  });
});
