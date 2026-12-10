// Puts the labels over the sky every frame. The text of a label is drawn by a component when what is
// labelled changes; where it stands follows the camera and is written straight into the element's style,
// so a frame costs no re-render and no allocation (frontend standard, section 2: «кадр»). Only the plate
// of a star is kept on the screen; an area whose constellation has left it is hidden, and so is an area
// that would run into the label of a larger constellation.

import { clampLabel, LabelRoom, onScreen, type Projector, type ScreenPoint } from '../game/labels';
import type { Vec3 } from '../game/vec';

/** How a label stands by its anchor: centred over it, or below and to the right (a plate by a star). */
export type Stance = 'above' | 'beside';

/** Gap between a plate and its star, CSS pixels. */
const BESIDE_GAP = 18;

interface Entry {
  readonly anchor: Vec3;
  readonly stance: Stance;
  /** The label's size, measured when it is first placed. */
  width: number;
  height: number;
  /** What was written last, so an unmoved label costs nothing. */
  x: number;
  y: number;
  shown: boolean;
}

export class LabelPlacer {
  private readonly entries = new Map<HTMLElement, Entry>();
  private readonly point: ScreenPoint = { x: 0, y: 0 };
  private projector: Projector | null = null;
  /** Area labels give way to each other: the larger constellation's label is placed first. */
  private readonly room = new LabelRoom();

  /** Where points of the sky land on the screen, once there is a renderer. */
  attach(projector: Projector): void {
    this.projector = projector;
  }

  /**
   * A `ref` for the element of a label stood at `anchor`; Preact calls it with `null` when the label goes.
   * Labels are placed in the order they were bound, and area labels give way in that order: `SkyLabels`
   * binds a new ref on every render, so the order is always that of `areaLabels` (the larger constellation
   * first). Memoising the ref or the component would keep a stale order.
   */
  bind(anchor: Vec3, stance: Stance): (element: HTMLElement | null) => void {
    let bound: HTMLElement | null = null;
    return (element) => {
      if (bound !== null) this.entries.delete(bound);
      bound = element;
      if (element === null) return;
      // Preact binds the same element anew on every render: whether it is shown is read from it, so a
      // label that leaves the screen on that frame is still hidden.
      const shown = element.style.visibility === 'visible';
      this.entries.set(element, { anchor, stance, width: 0, height: 0, x: NaN, y: NaN, shown });
    };
  }

  /** Once a frame, after the camera has moved. Allocates nothing: no iterator, no pair per label. */
  place(): void {
    if (this.projector === null) return;
    this.room.reset();
    this.entries.forEach(this.placeOne);
  }

  /** Bound once, so the frame creates no closure. */
  private readonly placeOne = (entry: Entry, element: HTMLElement): void => {
    const projector = this.projector;
    if (projector === null) return;
    // A plate stays on the screen by its star; an area stands over its constellation and goes with it.
    const gone =
      !projector.project(entry.anchor, this.point) ||
      (entry.stance === 'above' && !onScreen(this.point, projector.viewport));
    if (gone) {
      this.hide(element, entry);
      return;
    }
    if (entry.width === 0) {
      entry.width = element.offsetWidth;
      entry.height = element.offsetHeight;
    }
    this.stand(element, entry, projector.viewport);
  };

  private stand(element: HTMLElement, entry: Entry, screen: Projector['viewport']): void {
    const beside = entry.stance === 'beside';
    const centreX = beside ? this.point.x + BESIDE_GAP + entry.width / 2 : this.point.x;
    const centreY = beside ? this.point.y + BESIDE_GAP + entry.height / 2 : this.point.y - entry.height / 2;
    // The plate is kept on the screen; an area is not moved, it only goes when its anchor leaves.
    const left = beside ? clampLabel(centreX, entry.width, screen.width) : centreX - entry.width / 2;
    const top = beside ? clampLabel(centreY, entry.height, screen.height) : centreY - entry.height / 2;
    const x = Math.round(left);
    const y = Math.round(top);
    if (!beside && !this.room.take(x, y, entry.width, entry.height, entry.shown)) {
      this.hide(element, entry);
      return;
    }
    if (x !== entry.x || y !== entry.y) {
      element.style.transform = `translate(${String(x)}px, ${String(y)}px)`;
      entry.x = x;
      entry.y = y;
    }
    if (!entry.shown) {
      element.style.visibility = 'visible';
      entry.shown = true;
    }
  }

  private hide(element: HTMLElement, entry: Entry): void {
    if (!entry.shown) return;
    element.style.visibility = 'hidden';
    entry.shown = false;
  }
}
