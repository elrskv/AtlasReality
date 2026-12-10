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
  type Object3D,
} from 'three/webgpu';
import type { MutableVec } from '../game/camera';
import { burns, type Star } from '../game/stars';
import { levelAt } from '../game/views';
import { KNOWLEDGE_STAR, type Rgb } from './look';
import { starColour, starRadius, surfaceSeed } from './knowledgeStars';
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
} from './reveal';

/** How the close-up is framed and how it moves. */
const HERO = {
  /**
   * The star's radius as a share of the eye's distance: probe 021's star (radius 10 seen from ~75). With
   * the 48° lens of the probe (BUG-002) it fills about as much of the screen as the probe's star did.
   */
  share: 0.12,
  /** Never larger than this, world units: the ways around the star stay clear of it. */
  maxRadius: 30,
  /** The eye looks at the star when the point it looks at is this near the star's centre, world units. */
  lookingWithin: 4,
  /** How quickly the size follows its goal: the share of the way covered per second (exponential). */
  follow: 3,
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
/** The close-up's size may not exceed this share of the eye's distance: the eye stays outside it. */
const MAX_SHARE_OF_DISTANCE = 0.5;
/** Drawn after the knowledge stars and before the traveller's spark. */
const CORONA_ORDER = 1;
/**
 * A star not yet visited is drawn in close-up banked low, as its instance is (knowledgeStars.ts): this share
 * of the burning surface's brightness, this much of its pattern, this much of its corona.
 */
const DIM_SHARE = 0.32;
const DIM_CONTRAST = 0.45;
const DIM_CORONA = 0.35;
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
  private readonly sphereMaterial = new MeshBasicNodeMaterial();
  private readonly coronaMaterial = new SpriteNodeMaterial();
  private readonly geometry: SphereGeometry;
  private readonly sphere: Mesh;
  private readonly corona: Sprite;
  private at: Star | null = null;
  private drawn = 0;
  /** Where the star is and the colour of its light, for the gas around it. */
  readonly lightPosition: MutableVec = { x: 0, y: 0, z: 0 };
  lightColour: Rgb = [1, 1, 1];

  constructor(
    segments: number,
    private readonly reveals: RevealBook,
  ) {
    this.geometry = new SphereGeometry(1, segments, segments / 2);
    const { burn, flash } = catching(this.elapsed, this.burning, this.revealAt);
    const surface = plasma({
      normal: normalLocal,
      normalView,
      toCamera: positionViewDirection,
      flow: this.elapsed.mul(KNOWLEDGE_STAR.plasmaSpeed),
      seed: this.seed,
      colour: this.tint,
      contrast: mix(float(DIM_CONTRAST), float(1), burn),
    });
    const gain = mix(float(DIM_SHARE), float(1), burn).mul(HERO.gain);
    const flashed = vec3(...FLASH_COLOUR).mul(flash.mul(FLASH_SURFACE));
    this.sphereMaterial.colorNode = vec4(surface.mul(gain).add(flashed), 1);
    this.sphere = new Mesh(this.geometry, this.sphereMaterial);
    // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment -- the WebGPU material of a Sprite; three's types do not derive it from SpriteMaterial.
    this.corona = new Sprite(this.makeCorona());
    this.corona.renderOrder = CORONA_ORDER;
    this.group.add(this.sphere, this.corona);
    this.group.visible = false;
  }

  get object(): Object3D {
    return this.group;
  }

  /** The radius the star the author stands at is drawn with now, world units; 0 when none. */
  get radius(): number {
    return this.at === null ? 0 : this.drawn;
  }

  /** How strongly it lights the gas around it, 0–1: as much as it has grown towards the close-up. */
  get lightStrength(): number {
    if (this.at === null) return 0;
    const base = starRadius(this.at.generality);
    return Math.min(Math.max((this.drawn - base) / (HERO.maxRadius - base), 0), 1);
  }

  /**
   * Follow the star `standing` (or none), grown while the eye at `eye` looks at it from `target`.
   * Runs every frame: nothing is created.
   */
  update(seconds: number, standing: Star | null, eye: MutableVec, target: MutableVec, aspect: number): void {
    this.elapsed.value += seconds;
    if (standing?.id !== this.at?.id) this.take(standing);
    else if (standing !== this.at && standing !== null) this.refresh(standing);
    const star = this.at;
    if (star === null) {
      this.group.visible = false;
      return;
    }
    const [x, y, z] = star.position;
    const base = starRadius(star.generality);
    const away = Math.hypot(eye.x - x, eye.y - y, eye.z - z);
    // Only at the distance of a star (not of a constellation of one star, not zoomed out over it).
    const looking =
      Math.hypot(target.x - x, target.y - y, target.z - z) <= HERO.lookingWithin &&
      levelAt(away, aspect) === 'star';
    const goal = looking ? Math.min(Math.max(away * HERO.share, base), HERO.maxRadius) : base;
    this.drawn += (goal - this.drawn) * (1 - Math.exp(-HERO.follow * seconds));
    // The size lags behind its goal; a quick zoom in must still leave the eye outside the star.
    this.drawn = Math.min(this.drawn, Math.max(base, away * MAX_SHARE_OF_DISTANCE));
    this.group.visible = this.drawn > base * SHOWN_FROM;
    this.group.position.set(x, y, z);
    this.sphere.scale.setScalar(this.drawn);
    this.corona.scale.setScalar(this.drawn * HERO.coronaRadii);
    this.lightPosition.x = x;
    this.lightPosition.y = y;
    this.lightPosition.z = z;
  }

  dispose(): void {
    this.geometry.dispose();
    this.sphereMaterial.dispose();
    this.coronaMaterial.dispose();
    this.group.clear();
  }

  /** A new star to stand at: it starts at its own size and grows from there. */
  private take(star: Star | null): void {
    this.at = star;
    if (star === null) return;
    this.refresh(star);
    this.drawn = starRadius(star.generality);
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
    const { burn, flash, ring } = catching(this.elapsed, this.burning, this.revealAt);
    const fire = mix(float(DIM_CORONA), float(1), burn).add(flash.mul(FLASH_RAYS));
    // The ring of catching fire runs from the rim to the corona's edge as it fades (q: 0 centre, 1 edge).
    const rim = 1 / half;
    const ringAt = float(rim).add(ring.oneMinus().mul(RING_RUN - rim + RING_WIDTH));
    const wave = exp(q.length().sub(ringAt).div(RING_WIDTH).pow(2).negate()).mul(ring).mul(RING_GAIN);
    // The flash adds FLASH_RAYS to the rays and, apart, FLASH_HALO to a round glow at the rim that falls off
    // like the longest ray: its light stays round this star (clarification 22).
    const halo = float(1).div(fromRim.mul(CORONA_TIGHTNESS).pow(2).add(1)).mul(flash.mul(FLASH_HALO));
    const lit = glow.mul(breath).mul(fire).add(halo).mul(shown).add(wave);
    m.colorNode = vec4(colour.mul(lit).mul(float(CORONA_GAIN)), 1);
    m.transparent = true;
    m.depthWrite = false;
    m.blending = AdditiveBlending;
    return m;
  }
}
