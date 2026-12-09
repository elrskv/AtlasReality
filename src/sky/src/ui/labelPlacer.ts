// Puts the labels over the sky every frame. The text of a label is drawn by a component when what is
// labelled changes; where it stands follows the camera and is written straight into the element's style,
// so a frame costs no re-render and no allocation (frontend standard, section 2: «кадр»).

import { clampLabel, type Projector, type ScreenPoint } from '../game/labels';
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

  /** Where points of the sky land on the screen, once there is a renderer. */
  attach(projector: Projector): void {
    this.projector = projector;
  }

  /** A `ref` for the element of a label stood at `anchor`; Preact calls it with `null` when the label goes. */
  bind(anchor: Vec3, stance: Stance): (element: HTMLElement | null) => void {
    let bound: HTMLElement | null = null;
    return (element) => {
      if (bound !== null) this.entries.delete(bound);
      bound = element;
      if (element === null) return;
      this.entries.set(element, { anchor, stance, width: 0, height: 0, x: NaN, y: NaN, shown: false });
    };
  }

  /** Once a frame, after the camera has moved. */
  place(): void {
    const projector = this.projector;
    if (projector === null) return;
    for (const [element, entry] of this.entries) {
      if (!projector.project(entry.anchor, this.point)) {
        this.hide(element, entry);
        continue;
      }
      if (entry.width === 0) {
        entry.width = element.offsetWidth;
        entry.height = element.offsetHeight;
      }
      this.stand(element, entry, projector.viewport);
    }
  }

  private stand(element: HTMLElement, entry: Entry, screen: Projector['viewport']): void {
    const beside = entry.stance === 'beside';
    const centreX = beside ? this.point.x + BESIDE_GAP + entry.width / 2 : this.point.x;
    const centreY = beside ? this.point.y + BESIDE_GAP + entry.height / 2 : this.point.y - entry.height / 2;
    const x = Math.round(clampLabel(centreX, entry.width, screen.width));
    const y = Math.round(clampLabel(centreY, entry.height, screen.height));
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
