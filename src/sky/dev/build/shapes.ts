// Probe 030: what a frame of the build puts on the sky, in the game's own terms: the list of stars and the set
// of links, as `StarStore` and `linkSet` would hand them to the engine's modules.

import type { Link, LinkSet } from '../../src/game/linkSet';
import type { Star } from '../../src/game/stars';
import { distance, lerp } from '../../src/game/vec';
import type { Frame } from './builds';
import { NEAR, nearId, ROUTE, routeId, STEPS, TRAILS, type Place } from './world';

/** A thread shorter than this share of its length is not drawn yet. */
const LEAST_GROWTH = 0.004;
const GOLDEN = 0.6180339887498949;

/** The shift of the running lights for knowledge `id`, as the game derives it. */
const phaseOf = (id: number): number => (Math.abs(id) * GOLDEN) % 1;

const KINDLED: Pick<Star, 'kindled'> = { kindled: true };

function star(place: Place, id: number, at: Star['position'], visited: boolean, kindled: boolean): Star {
  return {
    id,
    name: place.name,
    kind: place.kind,
    largeArea: null,
    generality: place.generality,
    position: at,
    visited,
    ...(kindled ? KINDLED : {}),
  };
}

/** The stars of `frame`: the visited ones always, the route's as the build has them. */
export function starsOf(frame: Frame, run: number): Star[] {
  const stars = NEAR.map((place, j) => star(place, nearId(j, run), place.at, true, false));
  ROUTE.forEach((place, i) => {
    const state = frame.stars[i];
    if (state === undefined || state.mode === 'hidden') return;
    const lit = state.mode === 'lit';
    stars.push(star(place, routeId(i, run), state.at, lit, lit && frame.kindle));
  });
  return stars;
}

function routeLinks(frame: Frame, run: number): Link[] {
  const links: Link[] = [];
  let ran = 0;
  for (let i = 0; i < STEPS; i++) {
    const a = frame.stars[i];
    const b = frame.stars[i + 1];
    if (a === undefined || b === undefined) continue;
    const length = distance(a.at, b.at);
    const grown = frame.growth[i] ?? 0;
    if (grown > LEAST_GROWTH) {
      const to = routeId(i + 1, run);
      links.push({
        kind: 'route',
        from: routeId(i, run),
        to,
        fromAt: a.at,
        toAt: lerp(a.at, b.at, grown),
        neighbour: null,
        generality: null,
        place: -1,
        flowFrom: ran,
        flowTo: ran + length * grown,
        phase: phaseOf(to),
      });
    }
    ran += length;
  }
  return links;
}

function trailLinks(run: number): Link[] {
  return TRAILS.flatMap(([i, j]) => {
    const a = NEAR[i];
    const b = NEAR[j];
    if (a === undefined || b === undefined) return [];
    const to = nearId(j, run);
    return [
      {
        kind: 'trail' as const,
        from: nearId(i, run),
        to,
        fromAt: a.at,
        toAt: b.at,
        neighbour: to,
        generality: b.generality,
        place: -1,
        flowFrom: 0,
        flowTo: 0,
        phase: phaseOf(to),
      },
    ];
  });
}

/** The links of `frame`: the threads of the route as far as they have grown, and the trails of the visited stars. */
export function linksOf(frame: Frame, run: number): LinkSet {
  return { links: [...routeLinks(frame, run), ...trailLinks(run)], crowded: false, places: new Map() };
}
