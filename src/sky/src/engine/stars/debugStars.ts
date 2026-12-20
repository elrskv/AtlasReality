// Where a star is on the screen, for the tester's headless browser, which cannot find a star on the canvas
// by looking (BUG-017 cases): with `?debug` the page gets `atlasStarAt(id)` — the star's point in whole CSS
// pixels from the canvas's top left, or `null` where the sky has no such star, or it is behind the eye or off
// the screen. The canvas fills the page (`#sky`, `position: fixed; inset: 0`), so that is the page's top left
// too. A point does not promise a click reaches the star: a window, a name label or a nearer star may cover
// it. It reads what the game and the camera already keep; nothing changes with the flag.

import type { ScreenPoint } from '../../game/labels/labels';
import type { KnowledgeId } from '../../game/core/model';
import type { Vec3 } from '../../game/core/vec';

/** What is read: the engine projects, the star store knows where each star stands. */
export interface StarsOnScreen {
  readonly projector: {
    readonly viewport: { readonly width: number; readonly height: number };
    project(position: Vec3, into: ScreenPoint): boolean;
  };
  readonly stars: {
    get(id: KnowledgeId): { readonly position: Vec3 } | undefined;
    /** A star the sky does not show yet (veiled, or in the fog) has no point to click. */
    isHidden?(id: KnowledgeId): boolean;
  };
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
    if (star === undefined || source.stars.isHidden?.(id) === true) return null;
    if (!source.projector.project(star.position, point)) return null;
    const { width, height } = source.projector.viewport;
    // `+ 0` turns the -0 that rounding a point just left of the edge gives into 0.
    const x = Math.round(point.x) + 0;
    const y = Math.round(point.y) + 0;
    // Whole pixels inside the canvas: the last column and row are `width - 1` and `height - 1`.
    if (x < 0 || y < 0 || x >= width || y >= height) return null;
    return { x, y };
  };
  Object.defineProperty(page, 'atlasStarAt', { value: read, configurable: true });
  return read;
}
