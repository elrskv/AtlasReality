// The nebula (task T09): a box of gas around the author's stars, drawn by marching a ray through its
// volume step by step. The gas flows slowly; in the full tier its thin edges curl with fine noise —
// only there, where it shows, because fine noise everywhere doubles the cost (probe 021).

import {
  Break,
  cameraPosition,
  clamp,
  dot,
  exp,
  float,
  Fn,
  fract,
  If,
  Loop,
  max,
  min,
  mix,
  mx_noise_float,
  normalize,
  positionWorld,
  screenCoordinate,
  sin,
  smoothstep,
  texture3D,
  uniform,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import {
  BackSide,
  BoxGeometry,
  CustomBlending,
  Mesh,
  MeshBasicNodeMaterial,
  OneFactor,
  OneMinusSrcAlphaFactor,
  type Node,
  type Object3D,
  type Texture,
  type WebGPURenderer,
} from 'three/webgpu';
import { NEBULA, type TierLook } from './look';
import { volumeOnCpu, volumeOnGpu } from './nebulaVolume';

/** The ray stops gathering once the gas is this opaque. */
const OPAQUE = 0.97;
/** Flow: how far (box units) and how finely the gas sways. */
const SWAY_REACH = 0.012;
const SWAY_FREQUENCY = 6;
/** Phase speeds of the sway and of the curl, per unit of `NEBULA.flow`. */
const SWAY_SPEED = 10;
const CURL_SPEED = 4;
/** Transparent objects draw by `renderOrder`: the backdrop (−2) first, then the gas, then the stars. */
const NEBULA_ORDER = -1;
/** Density where the core colour takes over from the edge colours. */
const CORE_FROM = 0.7;
/** Hue between these is a blend of cold and warm; outside, one or the other: regions of clear colour. */
const HUE_LOW = 0.38;
const HUE_HIGH = 0.62;
/** Curl works on gas thinner than `CURL_BELOW`, most strongly around `CURL_FROM`. */
const CURL_FROM = 0.1;
const CURL_BELOW = 0.6;
/**
 * Interleaved gradient noise (Jimenez 2014): a per-pixel jitter of the first step that hides banding and
 * stays in [0, 1).
 */
const IGN_WEIGHTS = [0.06711056, 0.00583715] as const;
const IGN_SCALE = 52.9829189;

export class Nebula {
  private readonly elapsed = uniform(0);
  private readonly material = new MeshBasicNodeMaterial();
  private readonly mesh = new Mesh(new BoxGeometry(NEBULA.size, NEBULA.size, NEBULA.size), this.material);
  private volume: Texture | null = null;

  constructor(private readonly look: TierLook) {
    this.material.side = BackSide;
    this.material.transparent = true;
    // `march` returns light already premultiplied by its opacity: blend it as is (`premultipliedAlpha`
    // would multiply it once more and darken the thin edges).
    this.material.blending = CustomBlending;
    this.material.blendSrc = OneFactor;
    this.material.blendDst = OneMinusSrcAlphaFactor;
    this.material.depthWrite = false;
    this.mesh.renderOrder = NEBULA_ORDER;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  get object(): Object3D {
    return this.mesh;
  }

  /** Make the volume: on the GPU when `gpu`, else on the processor. Shows the nebula when done. */
  async prepare(renderer: WebGPURenderer, gpu: boolean): Promise<void> {
    const size = this.look.nebulaVoxels;
    this.volume = gpu ? await volumeOnGpu(renderer, size) : volumeOnCpu(size);
    this.material.colorNode = this.march(this.volume);
    this.material.needsUpdate = true;
    this.mesh.visible = true;
  }

  update(seconds: number): void {
    this.elapsed.value += seconds;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.volume?.dispose();
  }

  /** The colour of one pixel: the light the gas along its ray sends to the camera, premultiplied. */
  private march(volume: Texture): Node<'vec4'> {
    const steps = this.look.nebulaSteps;
    return Fn(() => {
      const origin = cameraPosition.div(NEBULA.size).add(0.5);
      const ray = normalize(positionWorld.sub(cameraPosition));
      const toLow = origin.negate().div(ray);
      const toHigh = float(1).sub(origin).div(ray);
      const near = max(max(min(toLow, toHigh).x, min(toLow, toHigh).y), min(toLow, toHigh).z);
      const far = min(min(max(toLow, toHigh).x, max(toLow, toHigh).y), max(toLow, toHigh).z);
      const start = max(near, 0);
      const step = far.sub(start).div(steps);
      const jitter = fract(fract(dot(screenCoordinate.xy, vec2(...IGN_WEIGHTS))).mul(IGN_SCALE));
      const light = vec4(0).toVar();
      Loop(steps, ({ i }) => {
        const p = origin.add(ray.mul(start.add(step.mul(float(i).add(jitter)))));
        const gas = this.sample(volume, p);
        const alpha = float(1).sub(exp(gas.x.mul(step).mul(-NEBULA.thickness * NEBULA.size)));
        const colour = this.colour(gas.x, gas.y);
        light.rgb.addAssign(colour.mul(alpha).mul(light.a.oneMinus()));
        light.a.addAssign(alpha.mul(light.a.oneMinus()));
        If(light.a.greaterThan(OPAQUE), () => {
          Break();
        });
      });
      return light;
    })();
  }

  /** Density (x) and hue (y) at box point `p`, swaying with time; curling at thin edges in full tier. */
  private sample(volume: Texture, p: Node<'vec3'>): Node<'vec2'> {
    const t = this.elapsed.mul(NEBULA.flow * SWAY_FREQUENCY * SWAY_SPEED);
    const sway = sin(p.yzx.mul(SWAY_FREQUENCY).add(t)).mul(SWAY_REACH);
    // An explicit level: implicit derivatives are undefined in the divergent loop and made black specks.
    const texel = texture3D(volume, p.add(sway)).level(float(0));
    if (!this.look.nebulaCurl) return texel.xy;
    const thin = smoothstep(0, CURL_FROM, texel.x).mul(smoothstep(CURL_FROM, CURL_BELOW, texel.x).oneMinus());
    const curl = mx_noise_float(
      p.mul(NEBULA.curlFrequency).add(vec3(0, this.elapsed.mul(NEBULA.flow * CURL_SPEED), 0)),
    );
    // The noise is −1…1; the curl only eats gas, so it is taken as 0…1.
    const bite = curl.mul(0.5).add(0.5);
    const eaten = clamp(texel.x.sub(thin.mul(bite).mul(NEBULA.curlDepth)), 0, 1);
    return vec2(eaten, texel.y);
  }

  /** Cold blue at thin edges, warm pink in wisps, a pale core where the gas is thick. */
  private colour(density: Node<'float'>, hue: Node<'float'>): Node<'vec3'> {
    const edge = mix(vec3(...NEBULA.cold), vec3(...NEBULA.warm), smoothstep(HUE_LOW, HUE_HIGH, hue));
    return mix(edge, vec3(...NEBULA.core), smoothstep(CORE_FROM, 1, density));
  }
}
