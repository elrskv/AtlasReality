// What each gesture does in the game: turning and moving go to the camera, clicks and taps go to the
// journey through the picker — the engine's answer to «what is under this point».

import type { CameraRig } from './camera';
import type { Controls, PointerKind } from './input';
import type { Journey } from './journey';
import type { KnowledgeId } from './model';
import type { TouchChoice } from './touchChoice';

/** The engine's answer to «which star is under this point of the screen». */
export interface Picker {
  pick(x: number, y: number): KnowledgeId | null;
}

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
 * The star under a click or tap, taken when it was let go: the tap acts a moment later, and a double tap opens
 * the card of what the first tap was on, when the camera may have moved on (`undefined` — nothing marked).
 */
class Marks {
  private marked: KnowledgeId | null | undefined;

  constructor(private readonly picker: Picker) {}

  mark(x: number, y: number): void {
    this.marked = this.picker.pick(x, y);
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
    return (kind === 'touch' ? this.marked : undefined) ?? this.picker.pick(x, y);
  }
}

/**
 * `choice` — the choice of a way by a finger (`TouchChoice`): at a star a tap names a way and flies nowhere.
 * Without it, or off a star, a finger names a star by the first tap and flies on the second, as before 1.4.
 */
export function gameControls(
  journey: Journey,
  camera: CameraRig,
  picker: Picker,
  choice?: Pick<TouchChoice, 'tap' | 'takes'>,
): Controls {
  const marks = new Marks(picker);
  const take = (x: number, y: number): KnowledgeId | null => marks.take(x, y);
  return {
    ...cameraControls(camera),
    mark: (x, y) => {
      marks.mark(x, y);
    },
    tap: (x: number, y: number, kind: PointerKind) => {
      if (choice?.tap(x, y, kind) !== true) journey.tap(marks.at(x, y, kind), kind);
    },
    flies: (x, y) => {
      if (choice?.takes(x, y, 'touch') === true) return false;
      const id = picker.pick(x, y);
      return id !== null && journey.hinted.value === id;
    },
    doubleTap: (x, y) => {
      const id = take(x, y);
      if (id !== null) journey.openCard(id);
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
