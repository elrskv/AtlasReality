// Where a star is on the screen, for the tester's headless browser, which cannot find a star on the canvas
// by looking (BUG-017 cases): with `?debug` the page gets `atlasStarAt(id)` — the star's point in CSS pixels
// from the page's top left (the canvas fills the page), or `null` where the sky has no such star, or it is
// behind the eye or off the screen. It reads what the game and the camera already keep; nothing changes
// with the flag.

import type { ScreenPoint } from '../game/labels';
import type { KnowledgeId } from '../game/model';
import type { Vec3 } from '../game/vec';

/** What is read: the engine projects, the star store knows where each star stands. */
export interface StarsOnScreen {
  readonly projector: {
    readonly viewport: { readonly width: number; readonly height: number };
    project(position: Vec3, into: ScreenPoint): boolean;
  };
  readonly stars: { get(id: KnowledgeId): { readonly position: Vec3 } | undefined };
}

/** Puts `atlasStarAt` on the page with `?debug`; returns the reader it put there, or null. */
export function exposeStarAt(
  source: StarsOnScreen,
  search: string,
  page: object = window,
): ((id: KnowledgeId) => { x: number; y: number } | null) | null {
  if (!new URLSearchParams(search).has('debug')) return null;
  const point: ScreenPoint = { x: 0, y: 0, depth: 0, scale: 0, radius: 0 };
  const read = (id: KnowledgeId): { x: number; y: number } | null => {
    const star = source.stars.get(id);
    if (star === undefined || !source.projector.project(star.position, point)) return null;
    const { width, height } = source.projector.viewport;
    if (point.x < 0 || point.y < 0 || point.x > width || point.y > height) return null;
    return { x: Math.round(point.x), y: Math.round(point.y) };
  };
  Object.defineProperty(page, 'atlasStarAt', { value: read, configurable: true });
  return read;
}
