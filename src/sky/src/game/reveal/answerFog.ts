import type { Vec3 } from '../core/vec';

// The answer fog (F001 1.4, clarification 27): where the fog stands and how thick it is. The numbers are the
// assistant's choice, tuned by the picture (criterion 8); the engine's look file is not the place for them.

/** Soft clouds ("parts") the fog is made of; the engine sums them in one small volume. */
export const FOG_PARTS = 8;
/** World units: the radius of the whole cloud while it waits (clarification 27: about 200). */
export const FOG_RADIUS = 200;
/** The fog is thin: the opacity at the centre never goes above this, however many parts overlap. */
export const FOG_MAX_DENSITY = 0.35;
/** Share of a part's radius, from the edge in, where its density falls to zero: the soft outer third. */
export const FOG_SOFT_EDGE = 1 / 3;
/** Density of one part at its centre; the sum is cut at `FOG_MAX_DENSITY`. */
export const FOG_PART_DENSITY = 0.15;
/** Radius of one part while the fog waits; the ring of parts stands 0.4 of the cloud from the centre. */
const WAIT_PART_RADIUS = FOG_RADIUS * 0.6;
const WAIT_RING_RADIUS = FOG_RADIUS * 0.4;
/** Radius of one part along the route (the clouds of probe 030 were 120-150 around the steps). */
const ROUTE_PART_RADIUS = 150;
/** Seconds the fog takes to come up, to flow to the route and to disperse; a part clears in `CLEAR_SECONDS`. */
export const FOG_FADE_IN_SECONDS = 1;
export const FOG_FLOW_SECONDS = 1;
export const FOG_DISPERSE_SECONDS = 1;
export const FOG_CLEAR_SECONDS = 0.5;

export type FogState = 'none' | 'waiting' | 'revealing' | 'done';

/**
 * How fast the fog moves during one reveal. The reveal's timeline sets it, so the fog is gone by the end
 * whatever the pace (reduced motion: 0.5 s for everything, clarification 27).
 */
export interface FogPace {
  /** Seconds to flow to the route (and to come up, if the fog was not shown). */
  readonly flowSeconds: number;
  /** Seconds a part takes to clear once the front has passed it. */
  readonly clearSeconds: number;
}

export const NORMAL_PACE: FogPace = { flowSeconds: FOG_FLOW_SECONDS, clearSeconds: FOG_CLEAR_SECONDS };

/** The pace that fits a reveal's gather and steps: never slower than normal, never longer than a step. */
export function paceFor(gatherSeconds: number, stepSeconds: number): FogPace {
  return {
    flowSeconds: Math.min(FOG_FLOW_SECONDS, gatherSeconds),
    clearSeconds: Math.min(FOG_CLEAR_SECONDS, stepSeconds > 0 ? stepSeconds : gatherSeconds),
  };
}

/** What the engine reads. The arrays are allocated once and rewritten in place. */
export interface FogView {
  readonly count: number;
  /** x, y, z of every part. */
  readonly centres: Float32Array;
  readonly radii: Float32Array;
  /** Density of every part at its centre (0 - `FOG_PART_DENSITY`); the engine sums and cuts at the maximum. */
  readonly densities: Float32Array;
}

const smooth = (k: number): number => k * k * (3 - 2 * k);

/** Share 0-1 of a part's density at `ratio` (distance over radius): full inside, soft over the outer third. */
export function falloff(ratio: number): number {
  const inner = 1 - FOG_SOFT_EDGE;
  if (ratio <= inner) return 1;
  if (ratio >= 1) return 0;
  return 1 - smooth((ratio - inner) / FOG_SOFT_EDGE);
}

export class AnswerFog {
  state: FogState = 'none';
  readonly view: FogView;

  private readonly centres = new Float32Array(FOG_PARTS * 3);
  private readonly radii = new Float32Array(FOG_PARTS);
  private readonly densities = new Float32Array(FOG_PARTS);
  /** Share 0-1 of the part's density now, where it is going and how fast (per second). */
  private readonly level = new Float32Array(FOG_PARTS);
  private readonly goal = new Float32Array(FOG_PARTS);
  private readonly rate = new Float32Array(FOG_PARTS);
  /** Where the part flows from and to. */
  private readonly fromCentres = new Float32Array(FOG_PARTS * 3);
  private readonly toCentres = new Float32Array(FOG_PARTS * 3);
  private readonly fromRadii = new Float32Array(FOG_PARTS);
  private readonly toRadii = new Float32Array(FOG_PARTS);
  /** Where the part stands along the route, in stars (0 = the first star). */
  private readonly place = new Float32Array(FOG_PARTS);
  private flowK = 1;
  private dispersing = false;
  private pace: FogPace = NORMAL_PACE;

  constructor() {
    this.view = {
      count: FOG_PARTS,
      centres: this.centres,
      radii: this.radii,
      densities: this.densities,
    };
  }

  /** Something of the fog is to be seen. */
  get shown(): boolean {
    for (let i = 0; i < FOG_PARTS; i++) if ((this.level[i] ?? 0) > 0) return true;
    return false;
  }

  /** The fog waits around this point: the parts stand at once, the density comes up in a second. */
  standAt(centre: Vec3): void {
    for (let i = 0; i < FOG_PARTS; i++) {
      const angle = ((i - 1) * 2 * Math.PI) / (FOG_PARTS - 1);
      const ring = i === 0 ? 0 : WAIT_RING_RADIUS;
      this.toCentres[i * 3] = centre[0] + Math.cos(angle) * ring;
      this.toCentres[i * 3 + 1] = centre[1] + (i % 2 === 0 ? 0.3 : -0.3) * ring;
      this.toCentres[i * 3 + 2] = centre[2] + Math.sin(angle) * ring;
      this.toRadii[i] = WAIT_PART_RADIUS;
    }
    this.snapToTarget();
    this.pace = NORMAL_PACE;
    this.raiseAll();
    this.state = 'waiting';
  }

  /**
   * The answer came: the parts flow (in `pace.flowSeconds`) to equal shares of the length of the route;
   * a part clears in `pace.clearSeconds`. Nothing happens without a point.
   */
  flowTo(positions: readonly Vec3[], pace: FogPace = NORMAL_PACE): void {
    const first = positions[0];
    if (first === undefined) return;
    const wasShown = this.shown;
    this.pace = pace;
    this.fromCentres.set(this.centres);
    this.fromRadii.set(this.radii);
    this.placeAlongRoute(positions);
    if (wasShown) {
      this.flowK = 0;
    } else {
      this.snapToTarget();
    }
    this.raiseAll(pace.flowSeconds);
    this.state = 'revealing';
  }

  /** The reveal ends now (a skip, or its time is up): no fog is left, the state is `done`. */
  finish(): void {
    if (this.state !== 'revealing') return;
    this.snapToTarget();
    this.level.fill(0);
    this.goal.fill(0);
    this.densities.fill(0);
    this.state = 'done';
  }

  /**
   * The front of the reveal, in stars passed (`frontAt`): a part clears when the front has passed
   * the middle of the star it stands at. Never undone by a smaller front.
   */
  part(front: number): void {
    if (this.state !== 'revealing') return;
    for (let i = 0; i < FOG_PARTS; i++) {
      if (this.goal[i] === 1 && front >= (this.place[i] ?? 0) + 0.5) {
        this.goal[i] = 0;
        this.rate[i] = 1 / this.pace.clearSeconds;
      }
    }
  }

  /** No answer: all the fog goes out in a second, no stars come. */
  disperse(): void {
    this.dispersing = true;
    for (let i = 0; i < FOG_PARTS; i++) {
      this.goal[i] = 0;
      this.rate[i] = 1 / FOG_DISPERSE_SECONDS;
    }
  }

  advance(seconds: number): void {
    if (!(seconds > 0)) return;
    if (this.flowK < 1) {
      this.flowK = Math.min(1, this.flowK + seconds / this.pace.flowSeconds);
      this.placeFlow(smooth(this.flowK));
    }
    let anyLevel = false;
    let anyGoal = false;
    for (let i = 0; i < FOG_PARTS; i++) {
      const now = this.level[i] ?? 0;
      const goal = this.goal[i] ?? 0;
      const step = (this.rate[i] ?? 0) * seconds;
      const next = now < goal ? Math.min(goal, now + step) : Math.max(goal, now - step);
      this.level[i] = next;
      this.densities[i] = next * FOG_PART_DENSITY;
      if (next > 0) anyLevel = true;
      if (goal > 0) anyGoal = true;
    }
    this.settle(anyLevel, anyGoal);
  }

  /** The density of the whole fog at a point of the world: the sum of the parts, cut at the maximum. */
  densityAt(x: number, y: number, z: number): number {
    let sum = 0;
    for (let i = 0; i < FOG_PARTS; i++) {
      const radius = this.radii[i] ?? 0;
      if (radius <= 0) continue;
      const d = Math.hypot(
        x - (this.centres[i * 3] ?? 0),
        y - (this.centres[i * 3 + 1] ?? 0),
        z - (this.centres[i * 3 + 2] ?? 0),
      );
      sum += (this.densities[i] ?? 0) * falloff(d / radius);
    }
    return Math.min(FOG_MAX_DENSITY, sum);
  }

  private settle(anyLevel: boolean, anyGoal: boolean): void {
    if (anyLevel || anyGoal) return;
    if (this.state === 'revealing' && !this.dispersing) this.state = 'done';
    else if (this.dispersing || this.state === 'waiting') this.state = 'none';
    this.dispersing = false;
  }

  /** The parts come up from where they stand: goal 1 for every one, in `seconds`. */
  private raiseAll(seconds = FOG_FADE_IN_SECONDS): void {
    this.dispersing = false;
    for (let i = 0; i < FOG_PARTS; i++) {
      this.goal[i] = 1;
      this.rate[i] = 1 / seconds;
    }
  }

  private snapToTarget(): void {
    this.centres.set(this.toCentres);
    this.radii.set(this.toRadii);
    this.flowK = 1;
  }

  private placeFlow(k: number): void {
    for (let i = 0; i < FOG_PARTS * 3; i++) {
      const from = this.fromCentres[i] ?? 0;
      this.centres[i] = from + ((this.toCentres[i] ?? 0) - from) * k;
    }
    for (let i = 0; i < FOG_PARTS; i++) {
      const from = this.fromRadii[i] ?? 0;
      this.radii[i] = from + ((this.toRadii[i] ?? 0) - from) * k;
    }
  }

  /** Parts at equal shares of the length of the broken line through the stars of the route. */
  private placeAlongRoute(positions: readonly Vec3[]): void {
    let total = 0;
    for (let s = 1; s < positions.length; s++) total += segment(positions, s);
    let segIndex = 1;
    let passed = 0;
    for (let i = 0; i < FOG_PARTS; i++) {
      const target = ((i + 0.5) / FOG_PARTS) * total;
      while (segIndex < positions.length - 1 && passed + segment(positions, segIndex) < target) {
        passed += segment(positions, segIndex);
        segIndex++;
      }
      const length = segIndex < positions.length ? segment(positions, segIndex) : 0;
      const k = length > 0 ? Math.min(1, Math.max(0, (target - passed) / length)) : 0;
      this.writeTarget(i, positions, segIndex, k);
    }
  }

  private writeTarget(part: number, positions: readonly Vec3[], segIndex: number, k: number): void {
    const a = positions[Math.max(0, segIndex - 1)];
    const b = positions[Math.min(positions.length - 1, segIndex)];
    if (a === undefined || b === undefined) return;
    for (let axis = 0; axis < 3; axis++) {
      this.toCentres[part * 3 + axis] = (a[axis] ?? 0) + ((b[axis] ?? 0) - (a[axis] ?? 0)) * k;
    }
    this.toRadii[part] = ROUTE_PART_RADIUS;
    this.place[part] = Math.max(0, segIndex - 1) + k;
  }
}

function segment(positions: readonly Vec3[], index: number): number {
  const a = positions[index - 1];
  const b = positions[index];
  if (a === undefined || b === undefined) return 0;
  return Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
}
