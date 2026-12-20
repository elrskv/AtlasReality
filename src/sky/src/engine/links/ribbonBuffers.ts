// The typed arrays of the link ribbons (task T59; F001 1.3, plan «Данные ленты»). A link is a quad of four
// vertices: the two ends, each with its two sides (`ribbonNodes.ts` pushes the sides apart across the view).
// Pure numbers, no three.js: `ribbons.ts` wraps the arrays into geometry. There are two buffers, one for the
// routes and one for the ways with the trail, because they are drawn with different materials. The arrays are
// written only when the set of links changes, and they grow by doubling, so a changing sky adds no memory.

import type { Link, LinkKind, LinkSet } from '../../game/sky/linkSet';
import { NO_EMERGE, type ThreadTimes } from '../core/emergence';
import { LINK, ROUTE_COLOUR, type Rgb } from '../core/look';
import { starColour } from '../core/starColour';

/** No thread comes out of the fog: every link is whole. */
const WHOLE: ThreadTimes = { threadAt: () => NO_EMERGE };

/** The names of the vertex attributes of a ribbon: the buffers write them, the nodes read them. */
export const RIBBON_ATTRIBUTE = {
  /** vec3: the two ends of the link; the vertex's own `position` is the end it belongs to. */
  from: 'linkFrom',
  to: 'linkTo',
  /** vec4: share of the way (0 or 1), side (−1 or +1), slot of the way for the glow (−1: none), still (0 or 1). */
  shape: 'linkShape',
  /** vec2: run coordinate in world units, phase shift 0–1. */
  flow: 'linkFlow',
  /** vec3: colour. */
  colour: 'linkColour',
  /** float: the moment of the sky's clock the thread begins to come out of the fog (`NO_EMERGE`: it is whole). */
  emerge: 'linkEmerge',
} as const;

const FIRST_CAPACITY = 64;
const VERTICES = 4;
const INDICES = 6;

/** Items per vertex of each attribute, by the names `ribbonNodes.ts` reads. */
const LAYOUT: Readonly<Record<string, number>> = {
  position: 3,
  [RIBBON_ATTRIBUTE.from]: 3,
  [RIBBON_ATTRIBUTE.to]: 3,
  [RIBBON_ATTRIBUTE.shape]: 4,
  [RIBBON_ATTRIBUTE.flow]: 2,
  [RIBBON_ATTRIBUTE.colour]: 3,
  [RIBBON_ATTRIBUTE.emerge]: 1,
};

export interface RibbonArrays {
  readonly position: Float32Array;
  readonly from: Float32Array;
  readonly to: Float32Array;
  readonly shape: Float32Array;
  readonly flow: Float32Array;
  readonly colour: Float32Array;
  readonly emerge: Float32Array;
  readonly index: Uint32Array;
}

/** The colour of a link: a route is warm; a way or a trail takes its neighbour star's colour, softened (§139); unknown is neutral (§143). */
export function linkColour(link: Link): Rgb {
  if (link.kind === 'route') return ROUTE_COLOUR;
  if (link.generality === null) return LINK.neutral;
  const [r, g, b] = starColour(link.generality);
  const w = LINK.wayWhite;
  return [r + (1 - r) * w, g + (1 - g) * w, b + (1 - b) * w];
}

function allocate(capacity: number): RibbonArrays {
  const floats = (name: string): Float32Array => new Float32Array(capacity * VERTICES * (LAYOUT[name] ?? 0));
  const index = new Uint32Array(capacity * INDICES);
  for (let i = 0; i < capacity; i++) {
    const v = i * VERTICES;
    index.set([v, v + 1, v + 2, v + 2, v + 1, v + 3], i * INDICES);
  }
  return {
    position: floats('position'),
    from: floats(RIBBON_ATTRIBUTE.from),
    to: floats(RIBBON_ATTRIBUTE.to),
    shape: floats(RIBBON_ATTRIBUTE.shape),
    flow: floats(RIBBON_ATTRIBUTE.flow),
    colour: floats(RIBBON_ATTRIBUTE.colour),
    emerge: floats(RIBBON_ATTRIBUTE.emerge).fill(NO_EMERGE),
    index,
  };
}

/** The ribbons of the links of some kinds. */
export class RibbonBuffer {
  readonly layout = LAYOUT;
  /** The links written. */
  count = 0;
  capacity: number;
  arrays: RibbonArrays;

  constructor(
    private readonly kinds: readonly LinkKind[],
    firstCapacity: number = FIRST_CAPACITY,
  ) {
    this.capacity = firstCapacity;
    this.arrays = allocate(firstCapacity);
  }

  get vertexCount(): number {
    return this.count * VERTICES;
  }

  get indexCount(): number {
    return this.count * INDICES;
  }

  /**
   * Write the links of this buffer's kinds; true when the arrays were made anew (the geometry must follow).
   * The steps of a route come out of the fog at the moments `times` gives; the other links are whole.
   */
  write(links: readonly Link[], times: ThreadTimes = WHOLE): boolean {
    const mine = links.filter((link) => this.kinds.includes(link.kind));
    let grew = false;
    while (mine.length > this.capacity) {
      this.capacity *= 2;
      grew = true;
    }
    if (grew) this.arrays = allocate(this.capacity);
    mine.forEach((link, i) => {
      this.writeLink(link, i, link.kind === 'route' ? times.threadAt(link.from, link.to) : NO_EMERGE);
    });
    this.count = mine.length;
    return grew;
  }

  private writeLink(link: Link, i: number, emerge: number): void {
    const a = this.arrays;
    const colour = linkColour(link);
    const slot = link.kind === 'way' ? link.place : -1;
    const still = link.kind === 'trail' ? 1 : 0;
    for (let k = 0; k < VERTICES; k++) {
      const v = i * VERTICES + k;
      const end = k >> 1;
      a.position.set(end === 0 ? link.fromAt : link.toAt, v * 3);
      a.from.set(link.fromAt, v * 3);
      a.to.set(link.toAt, v * 3);
      a.shape.set([end, (k & 1) === 0 ? -1 : 1, slot, still], v * 4);
      a.flow.set([end === 0 ? link.flowFrom : link.flowTo, link.phase], v * 2);
      a.colour.set(colour, v * 3);
      a.emerge[v] = emerge;
    }
  }
}

/** Both buffers of the sky's ribbons. */
export class RibbonBuffers {
  readonly routes = new RibbonBuffer(['route']);
  readonly ways = new RibbonBuffer(['way', 'trail']);

  /** Write a set into both; true when either was made anew. */
  write(set: LinkSet, times: ThreadTimes = WHOLE): boolean {
    const routes = this.routes.write(set.links, times);
    const ways = this.ways.write(set.links, times);
    return routes || ways;
  }
}
