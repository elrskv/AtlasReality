// The star the author stands at, in close-up (probe 021's star; game design, section 5). When the eye looks
// at the star it stands at, the star grows to fill the view the way the probe's star does, puts on a corona
// of streamers and lights the gas around it; when the eye steps back to a constellation or the whole sky,
// it shrinks back to its place among the others. The same plasma, colour and seed as its instance, so the
// growing star is the same star, not a different object.

import {
  atan,
  exp,
  float,
  mix,
  mx_fractal_noise_float,
  normalLocal,
  normalView,
  positionViewDirection,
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
import type { Star } from '../game/stars';
import { KNOWLEDGE_STAR, type Rgb } from './look';
import { starColour, starRadius, surfaceSeed } from './knowledgeStars';
import { plasma } from './plasma';

/** How the close-up is framed and how it moves. */
const HERO = {
  /** The star's radius as a share of the eye's distance: probe 021's star (radius 10 seen from ~75). */
  share: 0.12,
  /** Never larger than this, world units: the ways around the star stay clear of it. */
  maxRadius: 30,
  /** The eye looks at the star when the point it looks at is this near the star's centre, world units. */
  lookingWithin: 4,
  /** How quickly the size follows its goal: the share of the way covered per second (exponential). */
  follow: 3,
  /** HDR gain of the surface: its colour shows, its bright cells bloom. */
  gain: 1.05,
  /** The corona's sprite, in star radii; how fast its streamers drift. */
  coronaRadii: 9,
  streamerSpeed: 0.16,
} as const;
/** Corona: the falloff of the bright inner glow and of the faint outer one, in star radii. */
const CORONA_FALLOFF = 3.2;
const CORONA_HALO_FALLOFF = 1.1;
const CORONA_HALO = 0.03;
const CORONA_GAIN = 2;
/** Streamers: angular frequency; how much they vary the corona. */
const STREAMER_FREQUENCY = 2.2;
const STREAMER_DRIFT = 0.35;
/** Drawn after the knowledge stars and before the traveller's spark. */
const CORONA_ORDER = 1;
/** The size below which the close-up is not drawn at all: the instance shows the star. */
const SHOWN_FROM = 1.02;

export class HeroStar {
  private readonly group = new Group();
  private readonly elapsed = uniform(0);
  private readonly tint = uniform(new Vector3(1, 1, 1));
  private readonly seed = uniform(0);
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

  constructor(segments: number) {
    this.geometry = new SphereGeometry(1, segments, segments / 2);
    this.sphereMaterial.colorNode = vec4(
      plasma({
        normal: normalLocal,
        normalView,
        toCamera: positionViewDirection,
        flow: this.elapsed.mul(KNOWLEDGE_STAR.plasmaSpeed),
        seed: this.seed,
        colour: this.tint,
      }).mul(HERO.gain),
      1,
    );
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
  update(seconds: number, standing: Star | null, eye: MutableVec, target: MutableVec): void {
    this.elapsed.value += seconds;
    if (standing?.id !== this.at?.id) this.take(standing);
    const star = this.at;
    if (star === null) {
      this.group.visible = false;
      return;
    }
    const [x, y, z] = star.position;
    const base = starRadius(star.generality);
    const looking = Math.hypot(target.x - x, target.y - y, target.z - z) <= HERO.lookingWithin;
    const away = Math.hypot(eye.x - x, eye.y - y, eye.z - z);
    const goal = looking ? Math.min(Math.max(away * HERO.share, base), HERO.maxRadius) : base;
    this.drawn += (goal - this.drawn) * (1 - Math.exp(-HERO.follow * seconds));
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
    const colour = starColour(star.generality);
    this.lightColour = colour;
    this.tint.value.set(...colour);
    this.seed.value = surfaceSeed(star.position);
    this.drawn = starRadius(star.generality);
  }

  /** Probe 021's corona: bright at the rim, falling off, with streamers that drift with the angle. */
  private makeCorona(): SpriteNodeMaterial {
    const q = uv().sub(0.5).mul(2);
    // The sprite spans `coronaRadii` star radii edge to edge: its edge is half of that from the centre.
    const r = q.length().mul(HERO.coronaRadii / 2);
    const angle = atan(q.y, q.x);
    const streams = mx_fractal_noise_float(
      vec3(
        angle.cos().mul(STREAMER_FREQUENCY),
        angle.sin().mul(STREAMER_FREQUENCY),
        this.elapsed.mul(HERO.streamerSpeed).sub(r.mul(STREAMER_DRIFT)),
      ),
      3,
    );
    const rays = smoothstep(-0.25, 0.6, streams).mul(0.85).add(0.25);
    const fall = exp(r.sub(1).mul(-CORONA_FALLOFF))
      .mul(rays)
      .add(exp(r.sub(1).mul(-CORONA_HALO_FALLOFF)).mul(CORONA_HALO));
    const outside = smoothstep(0.92, 1.02, r);
    const colour = mix(this.tint, this.tint.mul(vec3(1.0, 0.6, 0.45)), smoothstep(1, 2.5, r));
    const m = this.coronaMaterial;
    // Additive blending weighs the colour by alpha: alpha 1 keeps the falloff as written.
    m.colorNode = vec4(colour.mul(fall).mul(outside).mul(float(CORONA_GAIN)), 1);
    m.transparent = true;
    m.depthWrite = false;
    m.blending = AdditiveBlending;
    return m;
  }
}
