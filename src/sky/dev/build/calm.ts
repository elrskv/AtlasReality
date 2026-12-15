// Probe 030, `&lights=calm`: a calmer route. The product's `routeLook` reads its numbers from `LINK.route`,
// which cannot be changed without editing src/, so this is the same look with its own numbers: lights twice as
// far apart, less than half as fast, softer and longer, and a steadier thread under them. The page puts it on
// the route mesh of the product's `Ribbons` in place of the product's material.

import { exp, float, fract, mix, uniform, vec3, vec4 } from 'three/tsl';
import { Mesh, type MeshBasicNodeMaterial, type Node, type Object3D, type UniformNode } from 'three/webgpu';
import { LINK, ROUTE_COLOUR } from '../../src/engine/look';
import {
  crossProfile,
  distanceShare,
  makePixelAngle,
  ribbonMaterial,
  ribbonPosition,
  ribbonShape,
} from '../../src/engine/ribbonNodes';

/** What differs from `LINK.route`: the thread brighter and steadier, the lights sparser, slower and softer. */
const CALM = { gain: 0.7, farShare: 0.8, spacing: 52, speed: 0.22, beadLength: 8, beadGain: 0.45 };
const R = { ...LINK.route, ...CALM };

/** The look of the route as `routeLook` draws it, with the calm numbers. */
function calmLook(time: UniformNode<'float'>): Node<'vec4'> {
  const s = ribbonShape();
  const profile = crossProfile(s.side, R.glowFalloff);
  const core = crossProfile(s.side, R.coreFalloff);
  const along = mix(float(1), float(R.farShare), s.along);
  const line = profile.mul(R.glow).add(core.mul(R.core)).mul(along).mul(R.gain);
  const running = fract(s.flow.div(R.spacing).sub(time.mul(R.speed)));
  const reach = running.sub(R.beadAt).mul(R.spacing).div(R.beadLength);
  const bead = exp(reach.mul(reach).negate())
    .mul(crossProfile(s.side, R.beadFalloff))
    .mul(R.beadGain)
    .mul(along);
  const colour = mix(vec3(...ROUTE_COLOUR), vec3(1, 1, 1), core.mul(R.coreWhite));
  return vec4(colour.mul(line.add(bead)).mul(distanceShare()), 1);
}

export class CalmRoute {
  private readonly time = uniform(0);
  private readonly pixelAngle = makePixelAngle();
  private readonly material: MeshBasicNodeMaterial;

  /** `ribbons` is the `Ribbons.object`: its first child is the mesh of the routes. */
  constructor(ribbons: Object3D) {
    const routes = ribbons.children[0];
    if (!(routes instanceof Mesh)) throw new Error('The routes mesh of the ribbons is missing');
    this.material = ribbonMaterial(ribbonPosition(LINK.routeHalfWidth, this.pixelAngle), calmLook(this.time));
    routes.material = this.material;
  }

  setPixelAngle(value: number): void {
    this.pixelAngle.value = value;
  }

  update(seconds: number): void {
    this.time.value += seconds;
  }

  dispose(): void {
    this.material.dispose();
  }
}
