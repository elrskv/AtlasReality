// Where the names of the stars stand on the screen, frame by frame (spec F001, clarification 25; §131).
// Pure: it knows no three.js and no markup, only a `Projector` and the sizes of the labels the windows
// measured. All its state is typed arrays made once, so a frame creates nothing (frontend standard, section 2).
//
// The order is the clarification's: the current star (always), the star under the cursor (always), the
// stars of the route by step, then the ways by how near they are on the screen to the current star. A label
// that would run into one placed before it (4 px apart at least) or into a reserved room is not placed, and
// one shown that is not placed this frame fades out over 0.2 s. There is no bonus for a label already shown.
// The 0.5 s hold of the clarification is the rule that a label leaves only when it must: it is off the
// screen, a label higher in the order took its place, the ways are past the cap, or a room was reserved.
// All of those take it at once, so no timer is kept; a new label waits only while a fading one stands where
// it would.

import { boxesTouch } from './labelBox';
import { clampLabel, LabelRoom, onScreen, type Projector, type ScreenPoint } from './labels';
import { LABEL_CAPACITY, LabelKind, type LabelCandidate, type LabelRules } from './starLabels';

/** What a label is doing: not drawn, drawn, or fading out. */
export const LabelState = { Hidden: 0, Shown: 1, Fading: 2 } as const;

/** How long a label takes to come and to go, seconds (the windows fade it by the same time). */
export const LABEL_FADE_SECONDS = 0.2;
/** The gap kept between two labels, CSS pixels, the same for all (clarification 25). */
export const LABEL_GAP = 4;
/** Between a star and its label, and between a star under the cursor and its plate, CSS pixels. */
const BELOW_GAP = 6;
const BESIDE_GAP = 18;
/** The radius, in world units, a star that is not in close-up is taken to have; its label stands below that. */
const WAY_RADIUS_WORLD = 7;
const WAY_RADIUS_MIN = 2;
const WAY_RADIUS_MAX = 24;
/** How many rooms the windows may reserve: the top line, the buttons, the line of the large area. */
const RESERVED_CAPACITY = 16;
const KIND_SPAN = 1_000_000;

/** A room on the screen the labels keep clear of: CSS pixels from the canvas's top left. */
export interface Room {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

export class LabelLayout {
  private candidates: readonly LabelCandidate[] = [];
  private count_ = 0;
  private readonly x = new Float64Array(LABEL_CAPACITY);
  private readonly y = new Float64Array(LABEL_CAPACITY);
  private readonly depth = new Float64Array(LABEL_CAPACITY);
  private readonly radius = new Float64Array(LABEL_CAPACITY);
  private readonly width = new Float64Array(LABEL_CAPACITY);
  private readonly height = new Float64Array(LABEL_CAPACITY);
  private readonly left = new Float64Array(LABEL_CAPACITY);
  private readonly top = new Float64Array(LABEL_CAPACITY);
  private readonly key = new Float64Array(LABEL_CAPACITY);
  private readonly fadeEnd = new Float64Array(LABEL_CAPACITY);
  private readonly order = new Uint8Array(LABEL_CAPACITY);
  private readonly state = new Uint8Array(LABEL_CAPACITY);
  private readonly on = new Uint8Array(LABEL_CAPACITY);
  private readonly reserved = new Float64Array(RESERVED_CAPACITY * 4);
  private reservedCount = 0;
  private readonly room = new LabelRoom(LABEL_GAP, LABEL_GAP);
  private readonly point: ScreenPoint = { x: 0, y: 0, depth: 0, scale: 0, radius: 0 };
  /** The ball of the current star this frame, for the ways that would hang on it. */
  private readonly hero = { set: false, x: 0, y: 0, radius: 0, depth: 0 };
  /** Where the current star projects this frame, on the screen or not: the point the ways rank from. */
  private readonly focus = { set: false, x: 0, y: 0 };
  /** The label of the current star when it stands this frame, else -1: the plate under the cursor keeps off it. */
  private current = -1;
  private viewport: Projector['viewport'] = { width: 0, height: 0 };

  constructor(private rules: LabelRules) {}

  get count(): number {
    return this.count_;
  }

  setRules(rules: LabelRules): void {
    this.rules = rules;
  }

  candidateAt(i: number): LabelCandidate | undefined {
    return this.candidates[i];
  }

  stateOf(i: number): number {
    return this.state[i] ?? LabelState.Hidden;
  }

  leftOf(i: number): number {
    return this.left[i] ?? 0;
  }

  topOf(i: number): number {
    return this.top[i] ?? 0;
  }

  widthOf(i: number): number {
    return this.width[i] ?? 0;
  }

  heightOf(i: number): number {
    return this.height[i] ?? 0;
  }

  /** Where the star of label `i` stood on the screen in the last frame. */
  starXOf(i: number): number {
    return this.x[i] ?? 0;
  }

  starYOf(i: number): number {
    return this.y[i] ?? 0;
  }

  keyOf(i: number): number {
    return this.key[i] ?? 0;
  }

  kindOf(i: number): number {
    return this.candidates[i]?.kind ?? LabelKind.Way;
  }

  /** Whether the star of label `i` was on the screen in the last frame. */
  onScreenAt(i: number): boolean {
    return this.on[i] === 1;
  }

  /**
   * A new set of labels. Runs when the set changes, not in a frame. A star kept in the set keeps what it
   * was doing and its size; a star new in it starts hidden and unmeasured.
   */
  setCandidates(next: readonly LabelCandidate[]): void {
    const before = this.candidates;
    const kept = {
      state: this.state.slice(),
      fadeEnd: this.fadeEnd.slice(),
      width: this.width.slice(),
      height: this.height.slice(),
      left: this.left.slice(),
      top: this.top.slice(),
      x: this.x.slice(),
      y: this.y.slice(),
    };
    this.candidates = next.slice(0, LABEL_CAPACITY);
    this.count_ = this.candidates.length;
    this.state.fill(0);
    this.width.fill(0);
    this.height.fill(0);
    this.on.fill(0);
    this.candidates.forEach((c, i) => {
      this.order[i] = i;
      const was = before.findIndex((b) => b.id === c.id);
      if (was < 0) return;
      this.state[i] = kept.state[was] ?? 0;
      this.fadeEnd[i] = kept.fadeEnd[was] ?? 0;
      this.width[i] = kept.width[was] ?? 0;
      this.height[i] = kept.height[was] ?? 0;
      this.left[i] = kept.left[was] ?? 0;
      this.top[i] = kept.top[was] ?? 0;
      // Where its star stood: a name hit before the next frame measures from it (BUG-016).
      this.x[i] = kept.x[was] ?? 0;
      this.y[i] = kept.y[was] ?? 0;
    });
  }

  /** The size the windows measured for label `i`; a label of no size is not placed. */
  setSize(i: number, width: number, height: number): void {
    if (i < 0 || i >= this.count_) return;
    this.width[i] = width;
    this.height[i] = height;
  }

  /** The rooms the labels keep clear of; read by the windows when they change, not in a frame. */
  setReserved(rooms: readonly Room[]): void {
    this.reservedCount = Math.min(rooms.length, RESERVED_CAPACITY);
    for (let i = 0; i < this.reservedCount; i++) {
      const r = rooms[i];
      if (r === undefined) continue;
      this.reserved.set([r.left, r.top, r.width, r.height], i * 4);
    }
  }

  /** One frame: where every label stands and what it is doing. `seconds` is a clock that only goes on. */
  layout(seconds: number, projector: Projector): void {
    const n = this.count_;
    if (n === 0) return;
    this.room.reset();
    for (let i = 0; i < this.reservedCount; i++) {
      const at = i * 4;
      this.room.occupy(
        this.reserved[at] ?? 0,
        this.reserved[at + 1] ?? 0,
        this.reserved[at + 2] ?? 0,
        this.reserved[at + 3] ?? 0,
      );
    }
    this.projectAll(projector);
    this.sortOrder(n);
    let ways = 0;
    for (let k = 0; k < n; k++) {
      const i = this.order[k] ?? 0;
      const placed = this.tryPlace(i, ways);
      if (placed && this.kindOf(i) === LabelKind.Way) ways++;
      this.settle(i, placed, seconds);
    }
  }

  /** Where every star is on the screen, where its label would stand, and how it ranks. */
  private projectAll(projector: Projector): void {
    this.hero.set = false;
    this.focus.set = false;
    this.current = -1;
    this.viewport = projector.viewport;
    for (let i = 0; i < this.count_; i++) {
      const c = this.candidates[i];
      this.on[i] = 0;
      if (c === undefined || !projector.project(c.position, this.point)) continue;
      // The ways rank by nearness to the current star even when it is off the screen or not drawn.
      if (c.kind === LabelKind.Current) this.takeFocus();
      if (!onScreen(this.point, projector.viewport) || (this.width[i] ?? 0) === 0) continue;
      this.x[i] = this.point.x;
      this.y[i] = this.point.y;
      this.depth[i] = this.point.depth;
      this.radius[i] =
        this.point.radius > 0
          ? this.point.radius
          : Math.min(Math.max(this.point.scale * WAY_RADIUS_WORLD, WAY_RADIUS_MIN), WAY_RADIUS_MAX);
      if (c.kind === LabelKind.Current) this.takeHero(i);
      else if (this.hangsOnHero(i)) continue;
      this.on[i] = 1;
      if (c.kind === LabelKind.Current) this.current = i;
      this.stand(i, c.kind, projector.viewport);
      this.key[i] = c.kind * KIND_SPAN + this.rankIn(i, c, projector.viewport);
    }
  }

  private takeFocus(): void {
    this.focus.set = true;
    this.focus.x = this.point.x;
    this.focus.y = this.point.y;
  }

  private takeHero(i: number): void {
    this.hero.set = true;
    this.hero.x = this.x[i] ?? 0;
    this.hero.y = this.y[i] ?? 0;
    this.hero.radius = this.radius[i] ?? 0;
    this.hero.depth = this.depth[i] ?? 0;
  }

  /** The star lies on the ball of the current star and is behind it: its label would hang on the ball. */
  private hangsOnHero(i: number): boolean {
    if (!this.hero.set) return false;
    const dx = (this.x[i] ?? 0) - this.hero.x;
    const dy = (this.y[i] ?? 0) - this.hero.y;
    return dx * dx + dy * dy < this.hero.radius * this.hero.radius && (this.depth[i] ?? 0) > this.hero.depth;
  }

  /** Place in its kind: the step of a route star, the pixels from the current star for a way. */
  private rankIn(i: number, c: LabelCandidate, viewport: Projector['viewport']): number {
    if (c.kind !== LabelKind.Way) return c.order;
    const fromX = this.focus.set ? this.focus.x : viewport.width / 2;
    const fromY = this.focus.set ? this.focus.y : viewport.height / 2;
    return Math.hypot((this.x[i] ?? 0) - fromX, (this.y[i] ?? 0) - fromY);
  }

  /** Where the label would stand: below its star, or beside it for a plate; kept on the screen. */
  private stand(i: number, kind: number, viewport: Projector['viewport']): void {
    const w = this.width[i] ?? 0;
    const h = this.height[i] ?? 0;
    const x = this.x[i] ?? 0;
    const y = this.y[i] ?? 0;
    const beside = kind === LabelKind.Named;
    const centreX = beside ? x + BESIDE_GAP + w / 2 : x;
    const centreY = beside ? y + BESIDE_GAP + h / 2 : y + (this.radius[i] ?? 0) + BELOW_GAP + h / 2;
    this.left[i] = Math.round(clampLabel(centreX, w, viewport.width));
    this.top[i] = Math.round(clampLabel(centreY, h, viewport.height));
  }

  /** Insertion sort of the order by key, in place: from frame to frame it barely changes. */
  private sortOrder(n: number): void {
    for (let k = 1; k < n; k++) {
      const moving = this.order[k] ?? 0;
      const key = this.keyAt(moving);
      let j = k - 1;
      while (j >= 0 && this.keyAt(this.order[j] ?? 0) > key) {
        this.order[j + 1] = this.order[j] ?? 0;
        j--;
      }
      this.order[j + 1] = moving;
    }
  }

  /** The key of a label; a star off the screen goes last so that it never stands in the way. */
  private keyAt(i: number): number {
    return this.on[i] === 1 ? (this.key[i] ?? 0) : Number.MAX_VALUE;
  }

  private tryPlace(i: number, ways: number): boolean {
    if (this.on[i] !== 1) return false;
    const kind = this.kindOf(i);
    if (kind === LabelKind.Current || kind === LabelKind.Named) {
      if (kind === LabelKind.Named) this.liftOffCurrent(i);
      this.room.occupy(this.leftOf(i), this.topOf(i), this.widthOf(i), this.heightOf(i));
      return true;
    }
    if (kind === LabelKind.Way && ways >= this.rules.maxWays) return false;
    if (this.state[i] === LabelState.Hidden && this.runsIntoFading(i)) return false;
    return this.room.take(this.leftOf(i), this.topOf(i), this.widthOf(i), this.heightOf(i));
  }

  /**
   * The plate of the star under the cursor is always placed (clarification 25); if beside its star it would
   * cover the label of the current star, it stands over its own star instead, kept on the screen.
   */
  private liftOffCurrent(i: number): void {
    const c = this.current;
    if (c < 0 || c === i) return;
    const boxesRun = boxesTouch(
      { left: this.leftOf(i), top: this.topOf(i), width: this.widthOf(i), height: this.heightOf(i) },
      { left: this.leftOf(c), top: this.topOf(c), width: this.widthOf(c), height: this.heightOf(c) },
      LABEL_GAP,
    );
    if (!boxesRun) return;
    const w = this.widthOf(i);
    const h = this.heightOf(i);
    const above = (this.y[i] ?? 0) - (this.radius[i] ?? 0) - BELOW_GAP - h / 2;
    this.left[i] = Math.round(clampLabel(this.x[i] ?? 0, w, this.viewport.width));
    this.top[i] = Math.round(clampLabel(above, h, this.viewport.height));
  }

  /** A label that is not yet drawn waits while one fading out stands where it would: no two texts at once. */
  private runsIntoFading(i: number): boolean {
    const left = this.leftOf(i);
    const top = this.topOf(i);
    const right = left + this.widthOf(i);
    const bottom = top + this.heightOf(i);
    for (let j = 0; j < this.count_; j++) {
      if (this.state[j] !== LabelState.Fading) continue;
      const clear =
        right <= this.leftOf(j) ||
        left >= this.leftOf(j) + this.widthOf(j) ||
        bottom <= this.topOf(j) ||
        top >= this.topOf(j) + this.heightOf(j);
      if (!clear) return true;
    }
    return false;
  }

  private settle(i: number, placed: boolean, seconds: number): void {
    const was = this.state[i];
    if (placed) {
      this.state[i] = LabelState.Shown;
    } else if (was === LabelState.Shown) {
      this.state[i] = LabelState.Fading;
      this.fadeEnd[i] = seconds + LABEL_FADE_SECONDS;
    } else if (was === LabelState.Fading && seconds >= (this.fadeEnd[i] ?? 0)) {
      this.state[i] = LabelState.Hidden;
    }
  }
}
