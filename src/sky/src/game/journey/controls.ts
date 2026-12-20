// What each gesture does in the game: turning and moving go to the camera, clicks and taps go to the
// journey through the picker — the engine's answer to «what is under this point».

import type { CameraRig } from '../camera/camera';
import { fingerFly, fingerOpensCard, fingerTap } from './fingers';
import type { Controls, PointerKind } from '../input/input';
import type { Journey } from './journey';
import type { KnowledgeId } from '../core/model';
import type { WayAim } from '../input/wayAim';

/** The engine's answer to «which star is under this point of the screen». */
export interface Picker {
  pick(x: number, y: number): KnowledgeId | null;
}

/** What a finger names at a point: the star under it, else the way whose thread passes near it. */
type Resolve = (x: number, y: number, kind: PointerKind) => KnowledgeId | null;

/** The gestures that only move the camera. */
function cameraControls(camera: CameraRig): Pick<Controls, 'hold' | 'rotate' | 'pan' | 'dolly'> {
  return {
    hold: (held) => {
      camera.hold(held);
    },
    rotate: (dx, dy) => {
      camera.rotate(dx, dy);
    },
    pan: (dx, dy) => {
      camera.pan(dx, dy);
    },
    dolly: (amount) => {
      camera.dolly(amount);
    },
  };
}

/**
 * The star under a click or tap, taken when it was let go: the tap acts a moment later, and a double click opens
 * the card, a double tap flies, to what the first one was on, when the camera may have moved on
 * (`undefined` — nothing marked).
 */
class Marks {
  private marked: KnowledgeId | null | undefined;

  constructor(
    private readonly picker: Picker,
    private readonly resolve: Resolve,
  ) {}

  mark(x: number, y: number, kind: PointerKind): void {
    this.marked = this.resolve(x, y, kind);
  }

  /** The marked star, or the one under the point now; the mark is used up. */
  take(x: number, y: number): KnowledgeId | null {
    const id = this.marked === undefined ? this.picker.pick(x, y) : this.marked;
    this.marked = undefined;
    return id;
  }

  /** The star of a tap: a mouse click's mark is used up by its tap, a finger's stays for the double tap. */
  at(x: number, y: number, kind: PointerKind): KnowledgeId | null {
    if (kind === 'mouse') return this.take(x, y);
    // A touch mark of `null` is a mark too: empty sky stays empty sky.
    return kind === 'touch' && this.marked !== undefined ? this.marked : this.resolve(x, y, kind);
  }
}

/**
 * `aim` — the way named by a finger that has no star under it: the way of the current star whose thread passes
 * near the tap (`WayAim`). A finger's tap names (on the current star it opens the card), its double tap flies to
 * what the first tap marked (§175); a star or a thread alike. The mouse and the pen never take threads.
 */
export function gameControls(
  journey: Journey,
  camera: CameraRig,
  picker: Picker,
  aim?: Pick<WayAim, 'at'>,
): Controls {
  const resolve: Resolve = (x, y, kind) =>
    picker.pick(x, y) ?? (kind === 'touch' ? (aim?.at({ x, y }) ?? null) : null);
  const marks = new Marks(picker, resolve);
  const take = (x: number, y: number): KnowledgeId | null => marks.take(x, y);
  return {
    ...cameraControls(camera),
    mark: (x, y, kind) => {
      marks.mark(x, y, kind);
    },
    tap: (x: number, y: number, kind: PointerKind) => {
      const id = marks.at(x, y, kind);
      if (kind === 'touch') fingerTap(journey, id);
      else journey.tap(id, kind);
    },
    opensCard: (x, y) => fingerOpensCard(journey, marks.at(x, y, 'touch')),
    doubleTap: (x, y, kind) => {
      const id = take(x, y);
      if (kind === 'touch') return fingerFly(journey, id);
      if (id !== null) journey.openCard(id);
      return id !== null;
    },
    hover: (x, y) => {
      journey.hover(picker.pick(x, y));
    },
    unhover: () => {
      journey.hover(null);
    },
    openCard: (at) => {
      if (at === null) {
        journey.openCard(null);
        return;
      }
      // A card opens on a star; on empty sky there is nothing to open.
      const id = picker.pick(at.x, at.y);
      if (id !== null) journey.openCard(id);
    },
    back: () => {
      void journey.back();
    },
  };
}
