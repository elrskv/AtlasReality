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
  pow,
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
  Vector3,
  CustomBlending,
  Mesh,
  MeshBasicNodeMaterial,
  OneFactor,
  OneMinusSrcAlphaFactor,
  type Node,
  type Object3D,
  type Texture,
  type Renderer,
} from 'three/webgpu';
import type { MutableVec } from '../game/camera';
import { NEBULA, type Rgb, type TierLook } from './look';
import { NebulaLight } from './nebulaLight';
import { volumeOnCpu, volumeOnGpu } from './nebulaVolume';

/** The ray stops once this little of what lies behind the gas still shows through. */
const CLEAR = 0.015;
/** Flow: how far (box units) and how finely the gas sways. */
const SWAY_REACH = 0.012;
const SWAY_FREQUENCY = 6;
/** Phase speeds of the sway and of the curl, per unit of `NEBULA.flow`. */
const SWAY_SPEED = 10;
const CURL_SPEED = 4;
/** Transparent objects draw by `renderOrder`: the backdrop (−2) first, then the gas, then the stars. */
const NEBULA_ORDER = -1;
/** Density where the pale core colour takes over. */
const CORE_FROM = 0.6;
/** Hue between these blends cold into warm (probe 021: a smooth mix, no hard regions). */
const HUE_LOW = 0.2;
const HUE_HIGH = 0.8;
/** Curl works on gas thinner than `CURL_BELOW`, most strongly around `CURL_FROM`. */
const CURL_FROM = 0.1;
const CURL_BELOW = 0.6;
/**
 * Interleaved gradient noise (Jimenez 2014): a per-pixel jitter of the first step that hides banding and
 * stays in [0, 1).
 */
const IGN_WEIGHTS = [0.06711056, 0.00583715] as const;
const IGN_SCALE = 52.9829189;
/** The star counts as moved when it is this far (box units, squared) from where the light was computed. */
const MOVED_SQUARED = 1e-10;

export class Nebula {
  private readonly elapsed = uniform(0);
  /** The star the author stands at lights the gas around it (probe 021): where (box units), its colour, how much. */
  private readonly lightAt = uniform(new Vector3());
  private readonly lightTint = uniform(new Vector3());
  private readonly lightStrength = uniform(0);
  private readonly material = new MeshBasicNodeMaterial();
  private readonly mesh = new Mesh(new BoxGeometry(NEBULA.size, NEBULA.size, NEBULA.size), this.material);
  private volume: Texture | null = null;
  /** The star's light through the gas (full tier only); null leaves the march as it was without it. */
  private lit: NebulaLight | null = null;
  /** Where (box units) the light volume was last computed, and the frames since. */
  private readonly litAt = new Vector3(Number.NaN, 0, 0);
  private framesSinceRelight = 0;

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
  async prepare(renderer: Renderer, gpu: boolean): Promise<void> {
    const size = this.look.nebulaVoxels;
    this.volume = gpu ? await volumeOnGpu(renderer, size) : volumeOnCpu(size);
    if (this.look.lightVoxels > 0 && gpu) {
      this.lit = new NebulaLight(this.look.lightVoxels, this.lightAt, this.look.nebulaGain);
      this.lit.prepare(renderer, this.volume);
      this.litAt.copy(this.lightAt.value);
    }
    this.material.colorNode = this.march(this.volume, this.lit?.texture ?? null);
    this.material.needsUpdate = true;
    this.mesh.visible = true;
  }

  update(seconds: number): void {
    this.elapsed.value += seconds;
  }

  /** Light the gas from the star at `position` (world units), of `colour`, `strength` 0–1 (0 is off). */
  light(position: MutableVec, colour: Rgb, strength: number): void {
    this.lightAt.value.set(position.x, position.y, position.z).divideScalar(NEBULA.size).addScalar(0.5);
    this.lightTint.value.set(...colour);
    this.lightStrength.value = strength;
  }

  /** Recompute the light volume every frame: the meter's measure of a recompute frame. */
  forceRelight = false;

  /** Whether the light volume is drawn and recomputed now: the tier has one and the light is on. */
  get relightable(): boolean {
    return this.lit !== null && this.lightStrength.value > 0;
  }

  /** Voxels along a side of the light volume; null when the tier draws none. */
  get lightVoxels(): number | null {
    return this.lit ? this.lit.voxels : null;
  }

  /**
   * Refresh the light volume when the star has moved, and otherwise every `relightFrames` frames; not while
   * the light is off. Call once a frame after `light`.
   */
  frame(renderer: Renderer): void {
    if (!this.relightable) return;
    this.framesSinceRelight++;
    const moved = this.litAt.distanceToSquared(this.lightAt.value) > MOVED_SQUARED;
    if (!this.forceRelight && !moved && this.framesSinceRelight < NEBULA.relightFrames) return;
    if (this.lit === null) return;
    this.lit.relight(renderer);
    this.litAt.copy(this.lightAt.value);
    this.framesSinceRelight = 0;
  }

  dispose(): void {
    this.lit?.dispose();
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.volume?.dispose();
  }

  /** The colour of one pixel: the light the gas along its ray sends to the camera, premultiplied. */
  private march(volume: Texture, lightVolume: Texture | null): Node<'vec4'> {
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
      // Probe 021: the gas glows and the gas and dust absorb, separately, so thin gas shines without hiding
      // the stars and dark lanes of dust cross it. The result is premultiplied: light, and how much of
      // what lies behind is covered.
      const light = vec3(0).toVar();
      const clear = float(1).toVar();
      Loop(steps, ({ i }) => {
        const p = origin.add(ray.mul(start.add(step.mul(float(i).add(jitter)))));
        const gas = this.sample(volume, p);
        const glow = this.plainGlow(p, gas).toVar();
        // With the light off the march reads no light volume at all: the switch compares honest costs.
        if (lightVolume !== null) {
          If(this.lightStrength.greaterThan(0), () => {
            glow.assign(this.litGlow(p, gas, ray, lightVolume));
          });
        }
        glow.mulAssign(NEBULA.glow * this.look.nebulaGain);
        const absorb = gas.x.mul(NEBULA.absorb).add(gas.z.mul(NEBULA.dustAbsorb)).mul(this.look.nebulaGain);
        light.addAssign(glow.mul(clear).mul(step));
        clear.mulAssign(exp(absorb.mul(step).negate()));
        If(clear.lessThan(CLEAR), () => {
          Break();
        });
      });
      return vec4(light, clear.oneMinus());
    })();
  }

  /** The glow without a light volume: the gas's colour and the star's falloff light, by density. */
  private plainGlow(p: Node<'vec3'>, gas: Node<'vec3'>): Node<'vec3'> {
    return this.colour(gas.x, gas.y).add(this.starlight(p)).mul(gas.x);
  }

  /**
   * The glow with the star's light through the gas (probe 022): the gas's own glow depends on being lit
   * (`emitShadow`, scaled by the light's strength, so at 0 it is the plain glow); the star's light scattered
   * by gas and, a little, by dust is shaded by the light volume and shaped by the Henyey-Greenstein phase.
   */
  private litGlow(p: Node<'vec3'>, gas: Node<'vec3'>, ray: Node<'vec3'>, lightVolume: Texture): Node<'vec3'> {
    const transmittance = texture3D(lightVolume, p.add(this.sway(p))).level(float(0)).x;
    // The star lights the gas around it, as far as `lightReach`: gas farther out glows as it does without it.
    const away = p.sub(this.lightAt);
    const reach = NEBULA.lightReach * NEBULA.lightReach;
    const fade = smoothstep(NEBULA.lightFadeFrom, NEBULA.lightEnd, away.length()).oneMinus();
    const near = float(reach).div(dot(away, away).add(reach)).mul(fade).mul(this.lightStrength);
    const own = this.colour(gas.x, gas.y)
      .mul(gas.x)
      .mul(mix(float(1), transmittance, near.mul(NEBULA.emitShadow)));
    const toLight = normalize(this.lightAt.sub(p));
    // Light from the star that scatters along the ray has gone the way the ray looks from the star's side:
    // looking towards the star through the gas is forward scatter.
    const g = NEBULA.forward;
    const cosine = dot(toLight, ray);
    const phase = float(1 - g * g).div(pow(max(float(1 + g * g).sub(cosine.mul(2 * g)), 1e-4), 1.5));
    const dust = vec3(...NEBULA.dustTint)
      .mul(gas.z)
      .mul(NEBULA.dustScatter);
    const scattered = this.lightTint
      .mul(near.mul(NEBULA.litStarlight))
      .mul(gas.x.add(dust))
      .mul(transmittance)
      .mul(phase);
    return own.add(scattered);
  }

  /** How far the gas has swayed at box point `p`. */
  private sway(p: Node<'vec3'>): Node<'vec3'> {
    const t = this.elapsed.mul(NEBULA.flow * SWAY_FREQUENCY * SWAY_SPEED);
    return sin(p.yzx.mul(SWAY_FREQUENCY).add(t)).mul(SWAY_REACH);
  }

  /** Density (x), hue (y) and dust (z) at box point `p`, swaying; curling at thin edges in full tier. */
  private sample(volume: Texture, p: Node<'vec3'>): Node<'vec3'> {
    // An explicit level: implicit derivatives are undefined in the divergent loop and made black specks.
    const texel = texture3D(volume, p.add(this.sway(p))).level(float(0));
    if (!this.look.nebulaCurl) return texel.xyz;
    const thin = smoothstep(0, CURL_FROM, texel.x).mul(smoothstep(CURL_FROM, CURL_BELOW, texel.x).oneMinus());
    const curl = mx_noise_float(
      p.mul(NEBULA.curlFrequency).add(vec3(0, this.elapsed.mul(NEBULA.flow * CURL_SPEED), 0)),
    );
    // The noise is −1…1; the curl only eats gas, so it is taken as 0…1.
    const bite = curl.mul(0.5).add(0.5);
    const eaten = clamp(texel.x.sub(thin.mul(bite).mul(NEBULA.curlDepth)), 0, 1);
    return vec3(eaten, texel.y, texel.z);
  }

  /** The light of the author's star on the gas at box point `p`: it falls off with the square of distance. */
  private starlight(p: Node<'vec3'>): Node<'vec3'> {
    const away = p.sub(this.lightAt);
    const soft = NEBULA.starlightReach * NEBULA.starlightReach;
    const fall = float(soft).div(dot(away, away).add(soft));
    return this.lightTint.mul(fall).mul(this.lightStrength).mul(NEBULA.starlight);
  }

  /** Cold teal blending into warm rose by hue, a pale core where the gas is thick. */
  private colour(density: Node<'float'>, hue: Node<'float'>): Node<'vec3'> {
    const edge = mix(vec3(...NEBULA.cold), vec3(...NEBULA.warm), smoothstep(HUE_LOW, HUE_HIGH, hue));
    return mix(edge, vec3(...NEBULA.core), smoothstep(CORE_FROM, 1, density));
  }
}
