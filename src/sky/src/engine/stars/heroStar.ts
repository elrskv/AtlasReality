// The star the author stands at, in close-up (probe 021's star; game design, section 5). When the eye looks
// at the star it stands at from the distance of a star, the star grows to fill the view the way the probe's star does, puts on a corona
// of streamers and lights the gas around it; when the eye steps back to a constellation or the whole sky,
// it shrinks back to its place among the others. The same plasma, colour and seed as its instance, so the
// growing star is the same star, not a different object.

import {
  atan,
  exp,
  float,
  max,
  mix,
  normalLocal,
  normalView,
  positionViewDirection,
  sin,
  smoothstep,
  uniform,
  uv,
  vec3,
  vec4,
} from 'three/tsl';
import {
  AdditiveBlending,
  Vector3,
  Group,
  Mesh,
  MeshBasicNodeMaterial,
  SphereGeometry,
  Sprite,
  SpriteNodeMaterial,
  type Node,
  type Object3D,
} from 'three/webgpu';
import type { MutableVec } from '../../game/camera/camera';
import type { KnowledgeId } from '../../game/core/model';
import { burns, type Star } from '../../game/sky/stars';
import { CLOSE_UP_MAX, closeUpLight, closeUpSize, roomAround } from '../../game/camera/views';
import { KNOWLEDGE_STAR, type Rgb, type StarBody } from '../core/look';
import { starRadius, surfaceSeed } from './knowledgeStars';
import { discMaterial, discOffset, discScale } from './starDisc';
import { starColour } from '../core/starColour';
import { plasma } from './plasma';
import {
  catching,
  FLASH_COLOUR,
  FLASH_HALO,
  FLASH_RAYS,
  FLASH_SURFACE,
  NO_REVEAL,
  RING_GAIN,
  RING_RUN,
  RING_WIDTH,
  type RevealBook,
} from '../core/ignition';
import { gasBoost, strained } from '../core/strain';

/** How the close-up is framed and how it moves. */
const HERO = {
  /** Luminance of the surface, whatever its hue: its colour shows, its hot cells bloom. */
  gain: 0.8,
  /** The corona's sprite spans this many star radii edge to edge. */
  coronaRadii: 9,
} as const;
/**
 * Corona, our own (not the probe's shader, article 27): straight rays of different lengths round the rim. Three
 * slow angular waves of unrelated frequencies are summed; where they agree, a ray reaches further out. Each
 * ray's glow falls off as 1 / (1 + (k·d / reach)²) from the rim.
 */
const RAY_WAVES: readonly { count: number; turn: number; shimmer: number }[] = [
  { count: 17, turn: 0.03, shimmer: 0.7 },
  { count: 29, turn: -0.02, shimmer: -0.9 },
  { count: 43, turn: 0.015, shimmer: 0.55 },
];
/** Falloff of the glow per star radius beyond the rim; the shortest ray's reach as a share of the longest. */
const CORONA_TIGHTNESS = 3;
const SHORTEST_RAY = 0.3;
const CORONA_GAIN = 1.6;
/** How much each wave's weight swells and shrinks: the rays' length changes this much. */
const SHIMMER_DEPTH = 0.4;
/** The corona breathes: how much and how fast (radians per second). */
const CORONA_BREATH = 0.12;
const CORONA_BREATH_SPEED = 0.9;
/** Far out the corona cools: the share of red, green and blue left at its edge. */
const CORONA_COOLING = [1.0, 0.6, 0.45] as const;
/** Drawn after the knowledge stars and before the traveller's spark. */
const CORONA_ORDER = 1;
/**
 * A star not yet visited is drawn in close-up banked low, as its instance is (knowledgeStars.ts): this share
 * of the burning surface's brightness, this much of its pattern, this much of its corona.
 */
const DIM_SHARE = 0.32;
const DIM_CONTRAST = 0.45;
const DIM_CORONA = 0.35;
/** How long the star left shrinks to its own size, and then the star come to grows into its close-up, seconds. */
const HANDOVER_SECONDS = 0.35;
/** The size below which the close-up is not drawn at all: the instance shows the star. */
const SHOWN_FROM = 1.02;

export class HeroStar {
  private readonly group = new Group();
  private readonly elapsed = uniform(0);
  private readonly tint = uniform(new Vector3(1, 1, 1));
  private readonly seed = uniform(0);
  /** 1 when the star is visited, 0 when not yet; the moment it began to catch fire (NO_REVEAL: it did not). */
  private readonly burning = uniform(1);
  private readonly revealAt = uniform(NO_REVEAL);
  /** The strain of a card being written and the flash of its ending (strain.ts), 0 for a star not written. */
  private readonly strainLevel = uniform(0);
  private readonly strainFlash = uniform(0);
  /** How much brighter it lights the gas while it strains or flashes: 1 for none (strain.ts, `gasBoost`). */
  private boost = 1;
  /** How much of its corona the star shows: as much as it has grown into its close-up (BUG-006), 0–1. */
  private readonly coronaShare = uniform(0);
  /** Where the disc stands from the star's centre (towards the eye) and how large its quad is (`discScale`). */
  private readonly discAt = uniform(new Vector3());
  private readonly discScale = uniform(1);
  private readonly discRadius = uniform(1);
  private readonly bodyMaterial: MeshBasicNodeMaterial | SpriteNodeMaterial;
  private readonly coronaMaterial = new SpriteNodeMaterial();
  /** The ball's triangles; `null` where the star is a disc. */
  private readonly geometry: SphereGeometry | null;
  private readonly body: Mesh | Sprite;
  private readonly corona: Sprite;
  private at: Star | null = null;
  private drawn = 0;
  /** How much of its close-up the star has while the close-up passes between stars, 0–1. */
  private presence = 0;
  private room: { star: Star | null; others: readonly unknown[]; size: number } = {
    star: null,
    others: [],
    size: Infinity,
  };
  /** How much of its light reaches the gas from where the eye is (views.ts, `closeUpLight`), 0–1. */
  private light = 0;
  /** Where the star is and the colour of its light, for the gas around it. */
  readonly lightPosition: MutableVec = { x: 0, y: 0, z: 0 };
  lightColour: Rgb = [1, 1, 1];

  constructor(
    segments: number,
    private readonly reveals: RevealBook,
    /** A ball of triangles, or a disc whose shader paints the ball (`TIER_LOOK[..].starBody`). */
    private readonly shape: StarBody = 'sphere',
  ) {
    if (shape === 'sphere') {
      this.geometry = new SphereGeometry(1, segments, segments / 2);
      const material = new MeshBasicNodeMaterial();
      material.colorNode = vec4(this.face(normalLocal, normalView, positionViewDirection), 1);
      this.bodyMaterial = material;
      this.body = new Mesh(this.geometry, material);
    } else {
      this.geometry = null;
      this.bodyMaterial = discMaterial(
        { position: this.discAt, scale: this.discScale, radius: this.discRadius },
        (s) => this.face(s.normalWorld, s.normalView, vec3(0, 0, 1)),
      );
      // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment -- the WebGPU material of a Sprite; three's types do not derive it from SpriteMaterial.
      this.body = new Sprite(this.bodyMaterial);
      // The disc's size and place live in uniforms; three's bounds know neither.
      this.body.frustumCulled = false;
    }
    // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment -- the WebGPU material of a Sprite; three's types do not derive it from SpriteMaterial.
    this.corona = new Sprite(this.makeCorona());
    this.corona.renderOrder = CORONA_ORDER;
    this.group.add(this.body, this.corona);
    this.group.visible = false;
  }

  /** The colour of the ball where its normal is `normal` (the object's axes) and `view` (view space), seen along `toCamera`. */
  private face(normal: Node<'vec3'>, view: Node<'vec3'>, toCamera: Node<'vec3'>): Node<'vec3'> {
    const caught = catching(this.elapsed, this.burning, this.revealAt);
    const { burn } = caught;
    const s = strained(this.strainLevel, this.strainFlash, this.elapsed, caught.flash);
    const surface = plasma({
      normal,
      normalView: view,
      toCamera,
      flow: this.elapsed.mul(KNOWLEDGE_STAR.plasmaSpeed),
      seed: this.seed,
      colour: this.tint,
      contrast: mix(float(DIM_CONTRAST), float(1), burn),
    });
    const gain = mix(float(DIM_SHARE), float(1), burn).mul(HERO.gain).mul(s.core);
    const flashed = vec3(...FLASH_COLOUR).mul(s.flash.mul(FLASH_SURFACE));
    return surface.mul(gain).add(flashed);
  }

  get object(): Object3D {
    return this.group;
  }

  /** The radius the star the author stands at is drawn with now, world units; 0 when none. */
  get radius(): number {
    return this.at === null ? 0 : this.drawn;
  }

  /** The knowledge of the star drawn in close-up now (not the one stood at while the close-up passes over), or `null`. */
  get starId(): KnowledgeId | null {
    return this.at?.id ?? null;
  }

  /** The strain and the flash of the writing of this star's card (strain.ts); 0, 0 for none. */
  strain(level: number, flash: number): void {
    this.strainLevel.value = level;
    this.strainFlash.value = flash;
    this.boost = gasBoost(level, flash);
  }

  /**
   * How strongly it lights the gas around it, 0–1: as much as it would grow towards the close-up with no
   * neighbour in the way (a crowded star lights the gas as much as a lone one), and none from the whole sky.
   * While its card is written it shines more (`gasBoost`): above 1 then.
   */
  get lightStrength(): number {
    return this.at === null ? 0 : this.light * this.boost;
  }

  /**
   * Follow the star `standing` (or none), grown by how near the eye at `eye` is (views.ts, `closeUpSize`):
   * the size depends on where the eye is, not on time, so a zoom never makes it swell and shrink back
   * (BUG-003). Only when the star stood at changes does time count: the close-up passes over in
   * `HANDOVER_SECONDS` each way instead of jumping. Runs every frame: nothing is created.
   */
  update(
    seconds: number,
    standing: Star | null,
    eye: MutableVec,
    aspect: number,
    others: readonly { readonly star: Star; readonly radius: number }[],
  ): void {
    this.elapsed.value += seconds;
    const step = seconds / HANDOVER_SECONDS;
    if (standing?.id !== this.at?.id) {
      // The star left shrinks to its own size first; then the close-up passes to the new one, which grows in.
      this.presence = Math.max(this.presence - step, 0);
      if (this.presence === 0 || this.at === null) this.take(standing);
    } else {
      if (standing !== this.at && standing !== null) this.refresh(standing);
      this.presence = Math.min(this.presence + step, 1);
    }
    const star = this.at;
    if (star === null) {
      this.group.visible = false;
      return;
    }
    const [x, y, z] = star.position;
    const base = starRadius(star.generality);
    const away = Math.hypot(eye.x - x, eye.y - y, eye.z - z);
    const room = this.roomFor(star, others);
    const eased = this.presence * this.presence * (3 - 2 * this.presence);
    this.drawn = base + (closeUpSize(away, base, aspect, room) - base) * eased;
    const full = closeUpSize(0, base, aspect, room);
    const growth = (closeUpSize(away, base, aspect) - base) / (CLOSE_UP_MAX - base);
    this.light = Math.min(Math.max(growth, 0), 1) * eased * closeUpLight(away, aspect);
    this.coronaShare.value = full > base ? (this.drawn - base) / (full - base) : 0;
    this.group.visible = this.drawn > base * SHOWN_FROM;
    this.group.position.set(x, y, z);
    this.fitBody(eye, star.position, away);
    this.corona.scale.setScalar(this.drawn * HERO.coronaRadii);
    this.lightPosition.x = x;
    this.lightPosition.y = y;
    this.lightPosition.z = z;
  }

  dispose(): void {
    this.geometry?.dispose();
    this.bodyMaterial.dispose();
    this.coronaMaterial.dispose();
    this.group.clear();
  }

  /** Make the ball `drawn` large: the sphere is scaled; the disc stands towards the eye at the size that shows the true silhouette. */
  private fitBody(eye: MutableVec, at: readonly [number, number, number], away: number): void {
    if (this.shape === 'sphere') {
      this.body.scale.setScalar(this.drawn);
      return;
    }
    const scale = discScale(away, this.drawn);
    const reach = away > 0 ? discOffset(this.drawn) / away : 0;
    this.discAt.value.set((eye.x - at[0]) * reach, (eye.y - at[1]) * reach, (eye.z - at[2]) * reach);
    this.discScale.value = scale;
    this.discRadius.value = this.drawn;
  }

  /** How large `star` may grow before it covers a neighbour; worked out again when the star or the sky changes. */
  private roomFor(star: Star, others: readonly { readonly star: Star; readonly radius: number }[]): number {
    if (this.room.star !== star || this.room.others !== others) {
      const around = others.map((o) => ({ position: o.star.position, radius: o.radius }));
      this.room = { star, others, size: roomAround(star.position, around) };
    }
    return this.room.size;
  }

  /** A new star to stand at: it starts at its own size and grows from there. */
  private take(star: Star | null): void {
    this.at = star;
    this.presence = 0;
    if (star !== null) this.refresh(star);
  }

  /** The same star, rewritten by the store (its generality arrived, it kindled): colour, seed, fire; same size now. */
  private refresh(star: Star): void {
    this.at = star;
    this.burning.value = burns(star) ? 1 : 0;
    this.revealAt.value = this.reveals.startOf(star);
    const colour = starColour(star.generality);
    this.lightColour = colour;
    this.tint.value.set(...colour);
    this.seed.value = surfaceSeed(star.position);
  }

  /** The corona: straight rays of different lengths round the rim, turning slowly, cooling outwards. */
  private makeCorona(): SpriteNodeMaterial {
    const q = uv().sub(0.5).mul(2);
    // The sprite spans `coronaRadii` star radii edge to edge: its edge is half of that from the centre.
    const half = HERO.coronaRadii / 2;
    const r = q.length().mul(half);
    const fromRim = max(r.sub(1), 0);
    const angle = atan(q.y, q.x);
    // `turn` turns a wave round the rim, radians per second. `shimmer` swells and shrinks each wave's
    // weight (radians per second of that swell): where the waves agree — where rays are long — changes
    // without turning them any faster, so the rays grow and shrink.
    const agree = RAY_WAVES.map(({ count, turn, shimmer }) =>
      sin(angle.add(this.elapsed.mul(turn)).mul(count)).mul(
        sin(this.elapsed.mul(shimmer).add(count)).mul(SHIMMER_DEPTH).add(1),
      ),
    )
      .reduce((sum, wave) => sum.add(wave), float(0))
      .div(RAY_WAVES.length);
    const reach = mix(float(SHORTEST_RAY), float(1), smoothstep(-0.3, 0.9, agree));
    const glow = float(1).div(fromRim.mul(CORONA_TIGHTNESS).div(reach).pow(2).add(1));
    // Hidden inside the sphere; faded before the sprite's square edge.
    const shown = smoothstep(0.95, 1.05, r).mul(smoothstep(half * 0.7, half, r).oneMinus());
    const colour = mix(this.tint, this.tint.mul(vec3(...CORONA_COOLING)), smoothstep(1, half * 0.5, r));
    const m = this.coronaMaterial;
    // Additive blending weighs the colour by alpha: alpha 1 keeps the falloff as written.
    const breath = sin(this.elapsed.mul(CORONA_BREATH_SPEED)).mul(CORONA_BREATH).add(1);
    const caught = catching(this.elapsed, this.burning, this.revealAt);
    const { burn, ring } = caught;
    const s = strained(this.strainLevel, this.strainFlash, this.elapsed, caught.flash);
    const fire = mix(float(DIM_CORONA), float(1), burn).add(s.flash.mul(FLASH_RAYS)).mul(s.rays);
    // The ring of catching fire runs from the rim to the corona's edge as it fades (q: 0 centre, 1 edge).
    const rim = 1 / half;
    const ringAt = float(rim).add(ring.oneMinus().mul(RING_RUN - rim + RING_WIDTH));
    const wave = exp(q.length().sub(ringAt).div(RING_WIDTH).pow(2).negate()).mul(ring).mul(RING_GAIN);
    // The flash adds FLASH_RAYS to the rays and, apart, FLASH_HALO to a round glow at the rim that falls off
    // like the longest ray: its light stays round this star (clarification 22).
    const halo = float(1).div(fromRim.mul(CORONA_TIGHTNESS).pow(2).add(1)).mul(s.flash.mul(FLASH_HALO));
    const lit = glow.mul(breath).mul(s.halo).mul(fire).add(halo).mul(shown).add(wave);
    m.colorNode = vec4(colour.mul(lit).mul(float(CORONA_GAIN)).mul(this.coronaShare), 1);
    m.transparent = true;
    m.depthWrite = false;
    m.blending = AdditiveBlending;
    return m;
  }
}
