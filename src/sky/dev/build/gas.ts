// Probe 030, variant D: the gas the constellation hides in. Not the nebula (which is far behind everything):
// a set of dark soft clouds, one sprite instanced, laid over the stars of the route, the middles of its steps
// and the visited stars. A cloud thins to nothing when the front of the parting reaches its place along the
// route. The probe's own approximation of «газ расходится вдоль маршрута»: the product's gas is a volume.

import {
  float,
  instancedBufferAttribute,
  mix,
  mx_noise_float,
  smoothstep,
  uniform,
  uv,
  vec3,
  vec4,
} from 'three/tsl';
import { InstancedBufferAttribute, Sprite, SpriteNodeMaterial } from 'three/webgpu';
import { distance, type Vec3 } from '../../src/game/vec';
import { ease } from './framing';
import { NEAR, ROUTE, STEPS } from './world';

interface Puff {
  readonly at: Vec3;
  /** Diameter, world units. */
  readonly size: number;
  /** Where along the route the front opens it, in steps. */
  readonly index: number;
}

const ROUTE_SIZE = 150;
const MIDDLE_SIZE = 120;
const NEAR_SIZE = 125;
/** A cloud opens over this much of the front's way, centred on its index. */
const OPENING = 0.8;
/** Clouds billow out by this share of their size as they thin. */
const BILLOW = 0.35;
const RENDER_ORDER = 5;

/** The route step nearest to `at`. */
function nearestStep(at: Vec3): number {
  let best = 0;
  ROUTE.forEach((place, i) => {
    if (distance(place.at, at) < distance(ROUTE[best]?.at ?? at, at)) best = i;
  });
  return best;
}

function puffs(): Puff[] {
  const list: Puff[] = ROUTE.map((place, index) => ({ at: place.at, size: ROUTE_SIZE, index }));
  for (let i = 0; i < STEPS; i++) {
    const a = ROUTE[i]?.at;
    const b = ROUTE[i + 1]?.at;
    if (a === undefined || b === undefined) continue;
    list.push({
      at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2],
      size: MIDDLE_SIZE,
      index: i + 0.5,
    });
  }
  for (const place of NEAR) list.push({ at: place.at, size: NEAR_SIZE, index: nearestStep(place.at) + 0.5 });
  return list;
}

const PUFFS = puffs();

export class Gas {
  readonly object: Sprite;
  private readonly material = new SpriteNodeMaterial();
  private readonly centres = new InstancedBufferAttribute(new Float32Array(PUFFS.length * 4), 4);
  private readonly opens = new InstancedBufferAttribute(new Float32Array(PUFFS.length), 1);
  private readonly time = uniform(0);
  private front: number | null = null;

  constructor() {
    PUFFS.forEach((puff, k) => {
      this.centres.array.set([...puff.at, puff.size], k * 4);
    });
    this.colour();
    // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment -- the WebGPU material of a Sprite; three's types do not derive it from SpriteMaterial.
    this.object = new Sprite(this.material);
    this.object.count = PUFFS.length;
    this.object.frustumCulled = false;
    this.object.renderOrder = RENDER_ORDER;
    this.object.visible = false;
  }

  /** Put the front of the parting at `front` steps of the route; `null` takes the gas away. */
  show(front: number | null): void {
    this.object.visible = front !== null;
    if (front === null || front === this.front) return;
    this.front = front;
    PUFFS.forEach((puff, k) => {
      const open = ease((front - (puff.index - OPENING / 2)) / OPENING);
      this.opens.array[k] = open;
      this.centres.array[k * 4 + 3] = puff.size * (1 + BILLOW * open);
    });
    this.centres.needsUpdate = true;
    this.opens.needsUpdate = true;
  }

  update(seconds: number): void {
    this.time.value += seconds;
  }

  dispose(): void {
    this.material.dispose();
  }

  /** A dark cloud, dense at its heart and ragged at its rim, that thins as it opens. */
  private colour(): void {
    const centre = instancedBufferAttribute<'vec4'>(this.centres, 'vec4');
    const open = instancedBufferAttribute<'float'>(this.opens, 'float');
    const q = uv().sub(0.5).mul(2);
    const seed = centre.x.mul(0.031).add(centre.z.mul(0.047));
    const drift = this.time.mul(0.12).add(seed);
    const noise = mx_noise_float(vec3(q.x.mul(2.1).add(seed), q.y.mul(2.1), drift))
      .mul(0.5)
      .add(0.5);
    const rim = q.length().add(noise.sub(0.5).mul(0.5));
    const body = smoothstep(0.35, 1, rim).oneMinus();
    const alpha = body.mul(mix(float(0.9), float(1), noise)).mul(open.oneMinus());
    const hue = mix(vec3(0.03, 0.08, 0.16), vec3(0.13, 0.24, 0.4), noise.mul(noise));
    const m = this.material;
    m.positionNode = centre.xyz;
    m.scaleNode = centre.w;
    m.colorNode = vec4(hue, alpha);
    m.transparent = true;
    m.depthWrite = false;
    m.depthTest = false;
  }
}
