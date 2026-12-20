// Puts the labels over the sky every frame. The text of a label is drawn by a component when what is
// labelled changes; where it stands follows the camera and is written straight into the element's style,
// so a frame costs no re-render and no allocation (frontend standard, section 2: «кадр»). Two kinds stand
// here: the area at each constellation of the whole sky (it is hidden when its constellation has left the
// screen, or when it would run into a larger one's), and the names of the stars (`LabelLayout` decides which
// stand and where; this class only writes it into the elements).

import { NameHit } from '../../game/labels/labelHit';
import { LabelLayout, LabelState, type Room } from '../../game/labels/labelLayout';
import { LabelRoom, onScreen, type Projector, type ScreenPoint } from '../../game/labels/labels';
import type { KnowledgeId } from '../../game/core/model';
import {
  LABEL_CAPACITY,
  LABEL_RULES,
  type LabelCandidate,
  type LabelRules,
} from '../../game/labels/starLabels';
import type { Vec3 } from '../../game/core/vec';

/**
 * What the names keep clear of: the top line, its buttons, the buttons at the current star, the corner row
 * («Спросить» and the switch of modes) and the notice (BUG-010).
 */
export const RESERVED = '.topbar__place, .topbar__button, .ways__row, .dock__corner > *, .notice';
/**
 * The rooms whose size or text moves with the page: observed, so that a change is measured at once. A notice
 * comes and goes: its area, which is always there, is observed instead. The corner row is as wide as the
 * screen, so its children are observed; the dock grows when the question field opens and moves them up.
 */
const WATCHED = '.topbar__place, .ways__row, .dock, .dock__corner > *, .notice-area';
/** The class of a label that is drawn; the stylesheet fades it in and out over `LABEL_FADE_SECONDS`. */
const SHOWN_CLASS = 'star-label--shown';

interface Entry {
  readonly anchor: Vec3;
  /** The label's size, measured when it is first placed. */
  width: number;
  height: number;
  /** What was written last, so an unmoved label costs nothing. */
  x: number;
  y: number;
  shown: boolean;
}

/** The rooms the names keep clear of, read from the page: when the set or the window changes, not in a frame. */
function readRooms(): Room[] {
  const rooms: Room[] = [];
  document.querySelectorAll(RESERVED).forEach((element) => {
    const box = element.getBoundingClientRect();
    if (box.width > 0 && box.height > 0) {
      rooms.push({ left: box.left, top: box.top, width: box.width, height: box.height });
    }
  });
  return rooms;
}

export class LabelPlacer {
  private readonly entries = new Map<HTMLElement, Entry>();
  private readonly point: ScreenPoint = { x: 0, y: 0, depth: 0, scale: 0, radius: 0 };
  private projector: Projector | null = null;
  /** Area labels give way to each other: the larger constellation's label is placed first. */
  private readonly room = new LabelRoom();

  private readonly layout = new LabelLayout(LABEL_RULES.full);
  private readonly nameHit = new NameHit();
  /** The elements of the names, by star; the plate of a star under the cursor is one of them. */
  private readonly named = new Map<KnowledgeId, HTMLElement>();
  /** The element of each candidate of the layout, in its order; `null` where none is drawn yet. */
  private elements: (HTMLElement | null)[] = [];
  /** What was written into each element last: its state and where it stands. */
  private readonly written = new Uint8Array(LABEL_CAPACITY);
  private readonly writtenX = new Float64Array(LABEL_CAPACITY);
  private readonly writtenY = new Float64Array(LABEL_CAPACITY);

  /** Watches the top line and the row of the area: a change of their size or text re-reads the rooms. */
  private readonly roomWatch: ResizeObserver | null =
    typeof ResizeObserver === 'undefined'
      ? null
      : new ResizeObserver(() => {
          this.measure();
        });
  private watched: Element[] = [];

  /** Where points of the sky land on the screen, once there is a renderer. */
  attach(projector: Projector): void {
    this.projector = projector;
  }

  /** Observe the elements that hold the rooms, again, since the page may have drawn new ones. */
  private watchRooms(): void {
    const watch = this.roomWatch;
    if (watch === null) return;
    const now = Array.from(document.querySelectorAll(WATCHED));
    if (now.length === this.watched.length && now.every((e, i) => e === this.watched[i])) return;
    watch.disconnect();
    this.watched = now;
    for (const element of now) watch.observe(element);
  }

  /**
   * A `ref` for the element of an area label stood at `anchor`; Preact calls it with `null` when the label
   * goes. Labels are placed in the order they were bound, and area labels give way in that order:
   * `SkyLabels` binds a new ref on every render, so the order is always that of `areaLabels` (the larger
   * constellation first). Memoising the ref or the component would keep a stale order.
   */
  bind(anchor: Vec3): (element: HTMLElement | null) => void {
    let bound: HTMLElement | null = null;
    return (element) => {
      if (bound !== null) this.entries.delete(bound);
      bound = element;
      if (element === null) return;
      // Preact binds the same element anew on every render: whether it is shown is read from it, so a
      // label that leaves the screen on that frame is still hidden.
      const shown = element.style.visibility === 'visible';
      this.entries.set(element, { anchor, width: 0, height: 0, x: NaN, y: NaN, shown });
    };
  }

  /** A `ref` for the element that names the star `id`: its label, or its plate while the cursor is on it. */
  bindStar(id: KnowledgeId): (element: HTMLElement | null) => void {
    let bound: HTMLElement | null = null;
    return (element) => {
      if (bound !== null && this.named.get(id) === bound) this.named.delete(id);
      bound = element;
      if (element !== null) this.named.set(id, element);
    };
  }

  /**
   * The set of stars named changed (or the text of a label did): take it into the layout, in `rules` of the
   * mode, once the elements are drawn. Measures them — one reflow for the set, none in a frame.
   */
  setStars(set: readonly LabelCandidate[], rules: LabelRules): void {
    this.layout.setRules(rules);
    this.layout.setCandidates(set);
    this.elements = set.slice(0, LABEL_CAPACITY).map((c) => this.named.get(c.id) ?? null);
    this.written.fill(LabelState.Hidden);
    this.writtenX.fill(NaN);
    this.writtenY.fill(NaN);
    this.measure();
  }

  /** The window changed shape, or a room the names keep clear of did (its observer calls this): measure again. */
  measure(): void {
    this.elements.forEach((element, i) => {
      if (element !== null) this.layout.setSize(i, element.offsetWidth, element.offsetHeight);
    });
    this.layout.setReserved(readRooms());
    this.watchRooms();
  }

  /** The star whose shown name is under `x`, `y` (CSS pixels of the sky): a tap on a name is on its star (BUG-016). */
  nameAt(x: number, y: number, named: KnowledgeId | null): KnowledgeId | null {
    return this.nameHit.at(this.layout, x, y, named);
  }

  /** Once a frame, after the camera has moved. Allocates nothing: no iterator, no pair per label. */
  place(): void {
    const projector = this.projector;
    if (projector === null) return;
    this.room.reset();
    this.entries.forEach(this.placeOne);
    this.layout.layout(performance.now() / 1000, projector);
    for (let i = 0; i < this.elements.length; i++) this.write(i);
  }

  /** Bound once, so the frame creates no closure. */
  private readonly placeOne = (entry: Entry, element: HTMLElement): void => {
    const projector = this.projector;
    if (projector === null) return;
    // An area stands over its constellation and goes with it.
    if (!projector.project(entry.anchor, this.point) || !onScreen(this.point, projector.viewport)) {
      this.hide(element, entry);
      return;
    }
    if (entry.width === 0) {
      entry.width = element.offsetWidth;
      entry.height = element.offsetHeight;
    }
    const x = Math.round(this.point.x - entry.width / 2);
    const y = Math.round(this.point.y - entry.height);
    if (!this.room.take(x, y, entry.width, entry.height, entry.shown)) {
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
  };

  private hide(element: HTMLElement, entry: Entry): void {
    if (!entry.shown) return;
    element.style.visibility = 'hidden';
    entry.shown = false;
  }

  /** Write what the layout says about the name `i` into its element: only what changed. */
  private write(i: number): void {
    const element = this.elements[i];
    if (element === undefined || element === null) return;
    const state = this.layout.stateOf(i);
    if (state !== LabelState.Hidden) this.move(element, i);
    if (state === this.written[i]) return;
    this.written[i] = state;
    element.style.visibility = state === LabelState.Hidden ? 'hidden' : 'visible';
    // A label that goes keeps its place and fades: the stylesheet takes the layout's 0.2 s over it.
    element.classList.toggle(SHOWN_CLASS, state === LabelState.Shown);
  }

  private move(element: HTMLElement, i: number): void {
    const x = this.layout.leftOf(i);
    const y = this.layout.topOf(i);
    if (x === this.writtenX[i] && y === this.writtenY[i]) return;
    element.style.transform = `translate(${String(x)}px, ${String(y)}px)`;
    this.writtenX[i] = x;
    this.writtenY[i] = y;
  }
}
