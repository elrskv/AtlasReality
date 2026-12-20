// What the sky labels and where (spec F001, «Что входит» 5 and 9): the plate of a star under the cursor,
// and the large area of each constellation on the whole sky. Pure choices; the engine projects the
// anchors to the screen and the windows draw the text (frontend standard, section 2).

import type {
  ConstellationInfo,
  KnowledgeId,
  KnowledgeView,
  LargeArea,
  LinkFamily,
  QuestionId,
  Way,
} from '../core/model';
import type { Star } from '../sky/stars';
import { add, distance, scale, type Vec3 } from '../core/vec';

/** A point of the screen, CSS pixels from the canvas's top left. Written in place, never created per frame. */
export interface ScreenPoint {
  x: number;
  y: number;
  /** How far the point is in front of the eye, world units. */
  depth: number;
  /** CSS pixels per world unit at that depth. */
  scale: number;
  /** The radius, in CSS pixels, the star at this point is drawn with in close-up; 0 for any other point. */
  radius: number;
}

/** What the engine tells about the screen: its size and where a point of the sky lands on it. */
export interface Projector {
  readonly viewport: { readonly width: number; readonly height: number };
  /** Write the screen point of `position` into `into`; `false` when the point is behind the eye. */
  project(position: Vec3, into: ScreenPoint): boolean;
}

/** The small plate by a star under the cursor (§46). */
export interface Plate {
  readonly id: KnowledgeId;
  readonly name: string;
  /** The caption of the link from the current star; `null` where there is none. */
  readonly caption: string | null;
  readonly family: LinkFamily | null;
  /** The large area of a way from the fog, once the service has told it. */
  readonly area: LargeArea | null;
  /** The star is a way from the current one: the cursor closes on it. */
  readonly isWay: boolean;
  /** The way is a link the AI proposed: «создано ИИ». */
  readonly aiMade: boolean;
  /** The target of the proposed way is in the registry or the author's: «из Википедии или ваше». */
  readonly confirmed: boolean;
  readonly position: Vec3;
}

/**
 * What the sky marks a way with. Mirrors `WayMark` of `game/card/proposed.ts`: this folder stands below
 * `game/card` and may not import it, so the caller fills the marks. `confirmed` is not «checked»
 * (constitution, article 10).
 */
export interface WayMarkData {
  readonly aiMade: boolean;
  readonly confirmed: boolean;
}

/** The marks of `way` of the knowledge `view`; given by the assembly. */
export type WayMarks = (view: KnowledgeView, way: Way) => WayMarkData;

/** The large area written at a constellation. */
export interface AreaLabel {
  readonly questionId: QuestionId;
  readonly area: LargeArea;
  /** How many of its stars the sky shows: the larger constellation keeps its label where they crowd. */
  readonly size: number;
  /** Above the constellation, in the world. */
  readonly position: Vec3;
}

/** Gap between a label and the edge of the screen, CSS pixels. */
export const LABEL_MARGIN = 8;
/** How far above its stars (in spreads of the constellation) and at least how far (world units) the area stands. */
const LIFT_SPREADS = 0.9;
const LIFT_MIN = 24;

/** The area most of `areas` have; of equals, the one met first. `null` where none has an area. */
export function majorityArea(areas: readonly (LargeArea | null)[]): LargeArea | null {
  const counts = new Map<LargeArea, number>();
  let best: LargeArea | null = null;
  let bestCount = 0;
  for (const area of areas) {
    if (area === null) continue;
    const count = (counts.get(area) ?? 0) + 1;
    counts.set(area, count);
    if (count > bestCount) {
      best = area;
      bestCount = count;
    }
  }
  return best;
}

/** Whether `point` lies on the screen. */
export function onScreen(point: Pick<ScreenPoint, 'x' | 'y'>, viewport: Projector['viewport']): boolean {
  return point.x >= 0 && point.x <= viewport.width && point.y >= 0 && point.y <= viewport.height;
}

/** The left or top edge of a label `size` long centred on `centre`, kept `LABEL_MARGIN` inside `limit`. */
export function clampLabel(centre: number, size: number, limit: number): number {
  const room = limit - size - 2 * LABEL_MARGIN;
  // A label longer than the screen keeps its start in view.
  if (room <= 0) return LABEL_MARGIN;
  return Math.min(Math.max(centre - size / 2, LABEL_MARGIN), LABEL_MARGIN + room);
}

/** The area label of every constellation whose stars are on the sky and have an area. */
export function areaLabels(
  constellations: readonly ConstellationInfo[],
  stars: readonly Star[],
): readonly AreaLabel[] {
  const byId = new Map(stars.map((star) => [star.id, star]));
  const labels: AreaLabel[] = [];
  for (const { questionId, steps } of constellations) {
    const members = steps.flatMap((id) => byId.get(id) ?? []);
    const area = majorityArea(members.map((star) => star.largeArea));
    if (area === null) continue;
    const middle = scale(members.map((star) => star.position).reduce(add), 1 / members.length);
    const spread = members.reduce((top, star) => Math.max(top, distance(star.position, middle)), 0);
    const lift = Math.max(LIFT_MIN, spread * LIFT_SPREADS);
    labels.push({
      questionId,
      area,
      size: members.length,
      position: [middle[0], middle[1] + lift, middle[2]],
    });
  }
  // The larger constellation takes its place first where labels would run into each other (`LabelRoom`).
  return labels.sort((a, b) => b.size - a.size);
}

/** Gap kept between two area labels, CSS pixels; a label already shown needs less to stay (no flicker). */
const ROOM_GAP = 6;
const ROOM_GAP_SHOWN = 2;
/** How many labels a frame keeps track of; past that they are shown without the check. */
const ROOM_CAPACITY = 96;

/**
 * The room on the screen taken by the labels of one frame: a label that would run into one already
 * placed gives way (is hidden). Reset at the start of every frame; allocates nothing after construction.
 * The area labels keep the default gaps; the labels of stars ask for one gap for all (clarification 25).
 */
export class LabelRoom {
  private readonly boxes = new Float64Array(ROOM_CAPACITY * 4);
  private count = 0;

  constructor(
    private readonly gap = ROOM_GAP,
    private readonly gapShown = ROOM_GAP_SHOWN,
  ) {}

  reset(): void {
    this.count = 0;
  }

  /** Take the box at `left`, `top` of `width` × `height` whether or not it runs into another. */
  occupy(left: number, top: number, width: number, height: number): void {
    if (this.count >= ROOM_CAPACITY) return;
    const at = this.count * 4;
    this.boxes[at] = left;
    this.boxes[at + 1] = top;
    this.boxes[at + 2] = left + width;
    this.boxes[at + 3] = top + height;
    this.count++;
  }

  /**
   * Take the box at `left`, `top` of `width` × `height`; `false` when it runs into one already taken. A
   * label that is `shown` keeps its place with a smaller gap, so two labels at the edge do not flicker.
   */
  take(left: number, top: number, width: number, height: number, shown = false): boolean {
    const right = left + width;
    const bottom = top + height;
    const gap = shown ? this.gapShown : this.gap;
    for (let i = 0; i < this.count; i++) {
      const at = i * 4;
      const clear =
        right + gap <= (this.boxes[at] ?? 0) ||
        left >= (this.boxes[at + 2] ?? 0) + gap ||
        bottom + gap <= (this.boxes[at + 1] ?? 0) ||
        top >= (this.boxes[at + 3] ?? 0) + gap;
      if (!clear) return false;
    }
    this.occupy(left, top, width, height);
    return true;
  }
}

/** The plate for knowledge `id` seen from the star `view`; `null` where the sky has no such star. */
export function plateFor(
  id: KnowledgeId | null,
  view: KnowledgeView | null,
  stars: { get(id: KnowledgeId): Star | undefined },
  fogArea: LargeArea | null,
  marks?: WayMarks,
): Plate | null {
  const star = id === null ? undefined : stars.get(id);
  if (id === null || star === undefined) return null;
  // A way of the star, or a link of its card (the «атлас» mode shows those).
  const way = [...(view?.ways ?? []), ...(view?.card?.links ?? [])].find((w): w is Way => w.to === id);
  const mark = way === undefined || view === null ? undefined : marks?.(view, way);
  return {
    id,
    name: star.name,
    aiMade: mark?.aiMade ?? false,
    confirmed: mark?.confirmed ?? false,
    caption: way?.label ?? null,
    family: way?.family ?? null,
    area: way !== undefined && way.family === null ? fogArea : null,
    isWay: way !== undefined,
    position: star.position,
  };
}
