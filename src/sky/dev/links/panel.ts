// Probe 027: one panel of the page, a cluster of stars with its links, its labels and its hover. It turns
// slowly (one turn in a minute) so that depth reads.

import { Group, Vector3, type PerspectiveCamera, type Scene, type UniformNode } from 'three/webgpu';
import { uniform } from 'three/tsl';
import { CLUSTER_RADIUS, makeCluster, makeLinks, type Cluster } from './data';
import { ClusterLabels } from './labels';
import { makeMotes } from './motes';
import { makeHover, ROUTE_WARM, routeRibbon, waysRibbon, type Hover } from './ribbon';
import { makeStars, type StarDraw } from './stars';
import type { Sprite } from 'three/webgpu';

export type WayMode = 'flow' | 'dash';

export interface PanelConfig {
  readonly ways: number;
  readonly mode: WayMode;
  readonly seed: number;
}

/** What the whole page shares: the clock, the mode of the picture and the box of the labels. */
export interface Shared {
  readonly time: UniformNode<'float'>;
  readonly simple: boolean;
  readonly lights: boolean;
  /** `?route=filament`: the route drawn as the hover filament (§137). */
  readonly route: 'line' | 'filament';
  /** The dashes are calmed near a star with many ways (§136); `?near=old` turns it off for comparison. */
  readonly nearFix: boolean;
  readonly links: boolean;
  readonly box: HTMLElement;
}

export interface Pointer {
  readonly x: number;
  readonly y: number;
}

/** The cursor picks a way when it is within this many pixels of its star. */
const PICK_REACH = 45;
/** How long the hover cycles stay on one way when nothing picks, seconds; and how long the lighting takes. */
const CYCLE = 1.5;
const LIGHTING = 0.25;
const TURN_SECONDS = 60;

export class Panel {
  readonly group = new Group();
  readonly cluster: Cluster;
  private readonly hover: Hover = makeHover();
  private readonly dashOn = uniform(0);
  private readonly labels: ClusterLabels;
  private motes: Sprite | null = null;
  private mode: WayMode;
  private target = -1;
  private changedAt = -10;

  constructor(
    scene: Scene,
    readonly config: PanelConfig,
    readonly originX: number,
    private readonly shared: Shared,
  ) {
    this.mode = config.mode;
    this.cluster = makeCluster(config.ways, config.seed);
    this.group.position.x = originX;
    this.addStars(many(config));
    if (shared.links) this.addLinks();
    this.setMode(config.mode);
    scene.add(this.group);
    this.labels = new ClusterLabels(shared.box, this.group, this.cluster, {
      size: shared.simple ? 12 : 13,
      maxWays: shared.simple ? 6 : 16,
    });
  }

  private addStars(crowded: boolean): void {
    const { current, route, ways } = this.cluster;
    const draws: StarDraw[] = [
      { ...current, gain: 1.3 },
      ...route.filter((s) => s !== current).map((s) => ({ ...s, gain: 0.9 })),
      ...ways.map((s) => ({ ...s, gain: crowded ? 0.5 : 0.65 })),
    ];
    const stars = makeStars(draws, this.shared.time);
    this.group.add(stars.mesh, stars.halo);
  }

  private addLinks(): void {
    const links = makeLinks(this.cluster, ROUTE_WARM);
    const env = {
      time: this.shared.time,
      hover: this.hover,
      dashOn: this.dashOn,
      dashGain: many(this.config) ? 0.5 : 0.75,
      simple: this.shared.simple,
      lights: this.shared.lights,
      route: this.shared.route,
      crowd: this.shared.nearFix && many(this.config),
    };
    this.group.add(
      waysRibbon(
        links.filter((l) => !l.isRoute),
        env,
      ),
      routeRibbon(
        links.filter((l) => l.isRoute),
        env,
      ),
    );
    if (this.shared.simple) return;
    const crowded = many(this.config);
    this.motes = makeMotes(
      links.filter((l) => !l.isRoute),
      crowded ? 32 : 48,
      crowded ? 0.32 : 1.0,
      this.shared.time,
    );
    this.group.add(this.motes);
  }

  currentMode(): WayMode {
    return this.mode;
  }

  setMode(mode: WayMode): void {
    this.mode = mode;
    this.dashOn.value = mode === 'dash' ? 1 : 0;
    if (this.motes !== null) this.motes.visible = mode === 'flow';
  }

  /** Turns the cluster and moves the hover and the labels to time `t`; `pointer` is the cursor, if it is about. */
  update(t: number, camera: PerspectiveCamera, width: number, height: number, pointer: Pointer | null): void {
    this.group.rotation.y = (t * 2 * Math.PI) / TURN_SECONDS + this.config.seed;
    this.group.updateMatrixWorld(true);
    const target = this.pick(t, camera, width, height, pointer);
    if (target !== this.target) {
      this.hover.prev.value = this.target;
      this.hover.cur.value = target;
      this.target = target;
      this.changedAt = t;
    }
    const k = Math.min((t - this.changedAt) / LIGHTING, 1);
    this.hover.k.value = k * k * (3 - 2 * k);
    this.labels.update(t, camera, width, height, target);
  }

  /** The way to light: the one under the cursor when it is over this panel, else the cycle. */
  private pick(
    t: number,
    camera: PerspectiveCamera,
    width: number,
    height: number,
    pointer: Pointer | null,
  ): number {
    if (pointer !== null && this.contains(camera, width, pointer.x)) {
      return this.labels.nearestWay(camera, width, height, pointer.x, pointer.y, PICK_REACH);
    }
    return Math.floor(t / CYCLE + this.config.seed) % this.config.ways;
  }

  private contains(camera: PerspectiveCamera, width: number, x: number): boolean {
    const half = CLUSTER_RADIUS * 1.07;
    const left = new Vector3(this.originX - half, 0, 0).project(camera);
    const right = new Vector3(this.originX + half, 0, 0).project(camera);
    return x >= ((left.x + 1) / 2) * width && x < ((right.x + 1) / 2) * width;
  }
}

const many = (config: PanelConfig): boolean => config.ways > 20;
