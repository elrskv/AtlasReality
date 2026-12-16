// Probe 028 (throwaway, never in src/): how a star of knowledge looks while the AI writes its card (7-30 s),
// and the moment the card is ready. Three variants of the writing state (A gathering light, B a pen-spark,
// C a ring being drawn) and one ready transition (the soft flash of probe 025 B' without its wave, three
// ways growing out, three old faint lines fading). `/` is a grid of moments, `?live` loops one star per
// variant, `?simple` draws on WebGL 2. The engine modules are imported read-only from src/sky.

import {
  atan,
  exp,
  float,
  fract,
  max,
  mix,
  normalLocal,
  normalView,
  positionViewDirection,
  sin,
  cos,
  smoothstep,
  step,
  uniform,
  uv,
  vec3,
  vec4,
} from 'three/tsl';
import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Group,
  Line,
  LineBasicNodeMaterial,
  Mesh,
  MeshBasicNodeMaterial,
  PerspectiveCamera,
  Scene,
  SphereGeometry,
  Sprite,
  SpriteNodeMaterial,
  Vector3,
  WebGPURenderer,
  type Node,
  type UniformNode,
} from 'three/webgpu';
import { FrameChain } from '../../src/sky/src/engine/scene/frame';
import { EXPOSURE, KNOWLEDGE_STAR, SPACE_COLOUR, STAR_TEMPERATURE } from '../../src/sky/src/engine/core/look';
import { plasma } from '../../src/sky/src/engine/stars/plasma';

// ---- numbers of the product's stars (knowledgeStars.ts) and of probe 025 --------------------------------
const GLOW_FALLOFF = 11;
const RAY_THINNESS = 140;
const RAY_LENGTH = 6.4;
const HALO_GAIN = 2.6;
const BREATH_DEPTH = 0.12;
const BREATH_SPEED = 1.1;
const SHIVER_DEPTH = 0.3;
const SHIVER_SPEED = 2.3;
const RAY_TURN = 0.1;
const DIM = KNOWLEDGE_STAR.dimBrightness;
const BURN = 1.3;
const DIM_CONTRAST = 0.45;
const DIM_GLOW = 0.6;
const DIM_RAYS = 0.35;
const TAU = Math.PI * 2;

// ---- the probe's own numbers ----------------------------------------------------------------------------
const RADIUS = 6;
const SPACING = 44;
type Variant = 'A' | 'B' | 'C' | 'D';
const QS = new URLSearchParams(location.search);
/** D: median writing time, seconds; the ring closes over it. */
const P50 = Number(QS.get('p50') ?? 8);
const D_START_R = 3; // radii: where the ring starts
const D_TENSION_HZ = 3;
const D_BURST = 0.4; // the small burst before the soft flash, seconds
const VARIANTS: readonly { id: Variant; name: string }[] = [
  { id: 'A', name: 'A. Сбор света' },
  { id: 'B', name: 'B. Перо' },
  { id: 'C', name: 'C. Кольцо' },
];
const ROW_D = { id: 'D' as Variant, name: 'D. Загрузчик' };
const ROW_D_Y = -SPACING * 2.25;
const A_PERIOD = 2;
const A_CONTRACT = 0.4; // halo radius shrinks to 60 %
const A_CORE = 0.15;
const B_TURN = 2.5;
const B_ORBIT = 2.0; // radii
const B_TILT = (66 * Math.PI) / 180;
const B_ROLL = (24 * Math.PI) / 180;
const B_MOTES = [0.3, 0.6, 0.9]; // radians behind the spark
const C_GROW = 3;
const C_HOLD = 0.3;
const C_FADE = 0.4;
const C_RING = 0.6; // of the halo sprite's half size (= 2.1 radii)
const READY_FADE_WRITING = 0.2; // writing effects die over this long once the card is ready
const WAYS_GROW = 0.8;
const OLD_FADE = 0.4;
const OLD_ALPHA = 0.3;
const WAY_ALPHA = 0.7;
const WAY_ANGLES = [52, 162, 296].map((d) => (d * Math.PI) / 180);
const WAY_LENGTHS = [3.4, 3.0, 3.7]; // radii, from the centre
const OLD_ANGLES = [20, 112, 235].map((d) => (d * Math.PI) / 180);
const OLD_LENGTHS = [3.0, 3.4, 3.1];
const FAR_PIXELS = 10;

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};

/** What the star's shader and sprites get this frame. */
interface Params {
  gain: number;
  contrast: number;
  flash: number;
  glow: number;
  rays: number;
  haloK: number; // < 1 draws the glow tighter
  rayK: number; // > 1 draws the rays shorter
  ringProg: number;
  ringAlpha: number;
  spark: number; // 0..1: B's spark and motes (size)
  sparkTurn: number; // radians
  ways: number; // 0..1 growth of the three ways
  oldAlpha: number;
  ringR: number; // of the halo sprite's half size
  shockR: number;
  shockA: number;
  burstT: number; // seconds since the answer, -1 before
  jx: number; // star jitter, radii
  jy: number;
  hx: number; // halo jitter, radii
  hy: number;
}

/** The star `tw` seconds into the writing (looping) and `tr` seconds after it is ready (< 0: not yet). */
function state(variant: Variant, tw: number, tr0: number): Params {
  // D: the answer first bursts for D_BURST seconds, then the soft flash starts
  const tr = variant === 'D' && tr0 >= 0 ? tr0 - D_BURST : tr0;
  const ready = tr >= 0;
  const write = ready ? Math.max(0, 1 - tr / READY_FADE_WRITING) : 1;
  const after = ready ? 1 : 0;
  // the B' soft flash of probe 025, as in reveal.ts
  const k = ready ? smooth(0.05, 0.45, tr) : 0;
  const flash = ready ? Math.exp(-8 * tr) : 0;
  const p: Params = {
    gain: DIM + (BURN - DIM) * k,
    contrast: DIM_CONTRAST + (1 - DIM_CONTRAST) * k,
    flash: flash * 1.1 * after,
    glow: DIM_GLOW + (1 - DIM_GLOW) * k + flash * 0.5 * after,
    rays: DIM_RAYS + (1 - DIM_RAYS) * k + flash * 0.6 * after,
    haloK: 1,
    rayK: 1,
    ringProg: 0,
    ringAlpha: 0,
    spark: 0,
    sparkTurn: 0,
    ways: ready ? smooth(0, 1, tr / WAYS_GROW) : 0,
    oldAlpha: ready ? OLD_ALPHA * (1 - smooth(0, 1, tr / OLD_FADE)) : OLD_ALPHA,
    ringR: C_RING,
    shockR: 0,
    shockA: 0,
    burstT: -1,
    jx: 0,
    jy: 0,
    hx: 0,
    hy: 0,
  };
  if (variant === 'A') {
    const s = (0.5 - 0.5 * Math.cos((TAU * tw) / A_PERIOD)) * write;
    p.haloK = 1 - A_CONTRACT * s;
    p.rayK = 1 + 0.5 * s;
    p.gain *= 1 + A_CORE * s;
    p.glow *= 1 + 2.2 * s;
  } else if (variant === 'B') {
    p.spark = write;
    p.sparkTurn = (TAU * tw) / B_TURN;
  } else if (variant === 'D') {
    const answered = tr0 >= 0;
    const u = tw / P50;
    // steady, the last 10 % of the time slightly slower (95 % of the circle at 90 % of the time)
    const prog = Math.min(u <= 0.9 ? u * (0.95 / 0.9) : 0.95 + 0.05 * Math.min((u - 0.9) / 0.1, 1), 1);
    const wr = answered ? Math.max(0, 1 - tr0 / 0.15) : 1;
    const closed = tw - P50;
    p.ringProg = Math.max(prog, 0);
    p.ringR = (D_START_R - (D_START_R - 1.03) * p.ringProg) / KNOWLEDGE_STAR.haloRadii / 0.5;
    p.ringAlpha = (closed < 0 ? 1 : Math.max(0, 1 - closed / 0.25)) * wr;
    // tension: closed, no answer yet
    const ten = closed > 0 ? wr : 0;
    const tt = Math.max(closed, 0);
    const amp = (0.2 + 0.2 * smooth(0, 6, tt)) * ten;
    const pulse = 0.5 - 0.5 * Math.cos(TAU * D_TENSION_HZ * tt);
    p.gain *= 1 + amp * pulse;
    p.glow *= 1 + 4 * amp * pulse;
    const flick = 0.55 + 0.9 * Math.abs(Math.sin(tw * 47) * Math.sin(tw * 29 + 1.3));
    p.rays *= 1 + ten * (flick - 1);
    p.rayK *= 1 + ten * 0.25 * Math.sin(tw * 37);
    p.jx = ten * 0.03 * (Math.sin(tw * 61) + Math.sin(tw * 37 + 2));
    p.jy = ten * 0.03 * (Math.sin(tw * 53 + 1) + Math.sin(tw * 43 + 4));
    p.hx = ten * 0.07 * (Math.sin(tw * 71 + 3) + Math.sin(tw * 29));
    p.hy = ten * 0.07 * (Math.sin(tw * 59 + 5) + Math.sin(tw * 41 + 1));
    if (answered && tr0 < D_BURST) {
      const b = tr0 / D_BURST;
      p.shockR = (1.1 + (D_START_R - 1.1) * (1 - (1 - b) * (1 - b))) / KNOWLEDGE_STAR.haloRadii / 0.5;
      p.shockA = 1 - b;
    }
    if (answered) {
      const pop = Math.exp(-tr0 * 9);
      p.flash += 2.4 * pop;
      p.glow += 1.4 * pop;
      p.rays += 1.4 * pop;
      p.burstT = tr0;
    }
  } else {
    const cycle = C_GROW + C_HOLD + C_FADE;
    const c = tw % cycle;
    p.ringProg = Math.min(c / C_GROW, 1);
    p.ringAlpha = (c < C_GROW + C_HOLD ? 1 : 1 - (c - C_GROW - C_HOLD) / C_FADE) * write;
  }
  return p;
}

// ---- star, halo, ring -----------------------------------------------------------------------------------
interface Uniforms {
  gain: UniformNode<'float'>;
  contrast: UniformNode<'float'>;
  flash: UniformNode<'float'>;
  glow: UniformNode<'float'>;
  rays: UniformNode<'float'>;
  haloK: UniformNode<'float'>;
  rayK: UniformNode<'float'>;
  ringProg: UniformNode<'float'>;
  ringAlpha: UniformNode<'float'>;
  ringR: UniformNode<'float'>;
  shockR: UniformNode<'float'>;
  shockA: UniformNode<'float'>;
}

function makeUniforms(): Uniforms {
  return {
    gain: uniform(DIM),
    contrast: uniform(DIM_CONTRAST),
    flash: uniform(0),
    glow: uniform(DIM_GLOW),
    rays: uniform(DIM_RAYS),
    haloK: uniform(1),
    rayK: uniform(1),
    ringProg: uniform(0),
    ringAlpha: uniform(0),
    ringR: uniform(C_RING),
    shockR: uniform(0),
    shockA: uniform(0),
  };
}

function starMesh(u: Uniforms, time: UniformNode<'float'>, seed: number): Mesh {
  const surface = plasma({
    normal: normalLocal,
    normalView,
    toCamera: positionViewDirection,
    flow: time.mul(KNOWLEDGE_STAR.plasmaSpeed),
    seed: float(seed),
    colour: vec3(...STAR_TEMPERATURE.middle),
    contrast: u.contrast,
  });
  const material = new MeshBasicNodeMaterial();
  material.colorNode = vec4(surface.mul(u.gain).add(vec3(1, 0.85, 0.7).mul(u.flash)), 1);
  return new Mesh(new SphereGeometry(1, 48, 24), material);
}

function haloSprite(u: Uniforms, time: UniformNode<'float'>, phase: number): Sprite {
  const angle = time.mul(RAY_TURN).add(phase);
  const flat = uv().sub(0.5).mul(2);
  const q = vec3(
    flat.x.mul(cos(angle)).sub(flat.y.mul(sin(angle))),
    flat.x.mul(sin(angle)).add(flat.y.mul(cos(angle))),
    0,
  );
  const r = flat.length();
  const breath = sin(time.mul(BREATH_SPEED).add(phase))
    .mul(BREATH_DEPTH)
    .add(1)
    .mul(u.haloK);
  const shiver = sin(time.mul(SHIVER_SPEED).add(phase * 3))
    .mul(SHIVER_DEPTH)
    .add(1);
  const glow = exp(r.mul(-GLOW_FALLOFF).div(breath));
  const rl = u.rayK.mul(RAY_LENGTH);
  const rayX = exp(q.y.abs().mul(-RAY_THINNESS)).mul(exp(q.x.abs().mul(-1).mul(rl).mul(shiver)));
  const rayY = exp(q.x.abs().mul(-RAY_THINNESS)).mul(exp(q.y.abs().mul(-1).mul(rl).mul(shiver)));
  // Variant C: a thin ring just outside the halo, an arc drawn clockwise from the top.
  const turn = fract(float(Math.PI / 2).sub(atan(flat.y, flat.x)).div(TAU));
  const inArc = float(1).sub(smoothstep(u.ringProg.sub(0.004), u.ringProg.add(0.004), turn));
  const head = exp(turn.sub(u.ringProg).div(0.025).pow(2).negate()).mul(step(0.001, u.ringProg)).mul(0.9);
  const line = exp(r.sub(u.ringR).div(0.011).pow(2).negate());
  const ring = line.mul(inArc.mul(step(0.001, u.ringProg)).add(head)).mul(u.ringAlpha).mul(1.5);
  const shock = exp(r.sub(u.shockR).div(0.022).pow(2).negate()).mul(u.shockA).mul(2.2);
  const light = glow
    .mul(u.glow)
    .add(max(rayX, rayY).mul(u.rays))
    .add(ring)
    .add(shock);
  const material = new SpriteNodeMaterial();
  material.colorNode = vec4(vec3(...STAR_TEMPERATURE.middle).mul(light).mul(HALO_GAIN), 1);
  material.transparent = true;
  material.depthWrite = false;
  material.blending = AdditiveBlending;
  // eslint-disable-next-line
  const sprite = new Sprite(material as any);
  sprite.scale.setScalar(RADIUS * KNOWLEDGE_STAR.haloRadii);
  return sprite;
}

/** A glowing dot of the pen-spark (B); `gain` is fixed per material. */
function sparkMaterial(gain: number): SpriteNodeMaterial {
  const r = uv().sub(0.5).mul(2).length();
  const light = exp(r.mul(-9)).add(exp(r.mul(-34)).mul(1.4));
  const material = new SpriteNodeMaterial();
  material.colorNode = vec4(vec3(1.0, 0.82, 0.55).mul(light).mul(gain), 1);
  material.transparent = true;
  material.depthWrite = false;
  material.blending = AdditiveBlending;
  return material;
}

const lineGeometry = new BufferGeometry();
lineGeometry.setAttribute('position', new Float32BufferAttribute([0, 0, 0, 1, 0, 0], 3));

function lineMaterial(): LineBasicNodeMaterial {
  const m = new LineBasicNodeMaterial();
  m.color = new Color(1.0, 0.78, 0.5);
  m.transparent = true;
  m.depthWrite = false;
  m.blending = AdditiveBlending;
  m.opacity = 0;
  return m;
}

// ---- the grid and the live row ----------------------------------------------------------------------------
interface Timing {
  tw: number;
  tr: number;
}
interface Placed {
  variant: Variant;
  u: Uniforms;
  star: Mesh;
  halo: Sprite;
  sparks: Sprite[]; // spark + 3 motes (B only)
  newLines: Line[];
  oldLines: Line[];
  newMaterial: LineBasicNodeMaterial;
  oldMaterial: LineBasicNodeMaterial;
  x: number;
  y: number;
  /** Scale against RADIUS: 1 for a normal star, small for the far one (set after the camera is fitted). */
  far: boolean;
  scale: number;
  timing: (t: number) => Timing;
}

interface Column {
  label: string;
  group: 'write' | 'ready' | 'after' | 'far';
  timing: (variant: Variant) => Timing;
}

const WRITE_AT = [0, 0.5, 1.0, 1.5, 2.2];
const READY_AT = [0.1, 0.3, 0.8];
const READY_TW = 1.5; // where the writing was when the card became ready
const FAR_TW: Record<Variant, number> = { A: 1.0, B: 0.5, C: 2.2, D: 0.5 * P50 };
const num = (n: number): string => String(n).replace('.', ',');
const COLUMNS: readonly Column[] = [
  ...WRITE_AT.map((s): Column => ({ label: `${num(s)} с`, group: 'write', timing: () => ({ tw: s, tr: -1 }) })),
  ...READY_AT.map((s): Column => ({ label: `${num(s)} с`, group: 'ready', timing: () => ({ tw: READY_TW, tr: s }) })),
  { label: '2 с', group: 'after', timing: () => ({ tw: READY_TW, tr: 2 }) },
  { label: '', group: 'far', timing: (v) => ({ tw: FAR_TW[v], tr: -1 }) },
];
/** Row D has its own moments: the ring at 0/25/50/75 %, closed, tension, the burst, after. */
const D_COLUMNS: readonly Column[] = [
  { label: '0', group: 'write', timing: () => ({ tw: 0, tr: -1 }) },
  { label: '25 %', group: 'write', timing: () => ({ tw: 0.25 * P50, tr: -1 }) },
  { label: '50 %', group: 'write', timing: () => ({ tw: 0.5 * P50, tr: -1 }) },
  { label: '75 %', group: 'write', timing: () => ({ tw: 0.75 * P50, tr: -1 }) },
  { label: 'замкнулось', group: 'write', timing: () => ({ tw: P50, tr: -1 }) },
  { label: 'напряжение', group: 'ready', timing: () => ({ tw: P50 + 2.5, tr: -1 }) },
  { label: 'взрыв 0,1 с', group: 'ready', timing: () => ({ tw: P50 + 3, tr: 0.1 }) },
  { label: 'взрыв 0,3 с', group: 'ready', timing: () => ({ tw: P50 + 3, tr: 0.3 }) },
  { label: 'после', group: 'after', timing: () => ({ tw: P50 + 3, tr: D_BURST + 2 }) },
  { label: 'издалека', group: 'far', timing: () => ({ tw: 0.5 * P50, tr: -1 }) },
];
const GAP = 0.45; // extra column widths between the groups
const ANSWER_AT = Number(QS.get('answer') ?? P50 + 3);
const SHELL = Array.from({ length: 18 }, (_, i) => {
  // a spiral over the sphere of directions
  const z = 1 - (2 * (i + 0.5)) / 18;
  const a = i * 2.399963;
  const r = Math.sqrt(1 - z * z);
  return new Vector3(r * Math.cos(a), r * Math.sin(a), z);
});

function columnX(index: number, cols: readonly Column[]): number {
  let x = 0;
  for (let i = 1; i <= index; i++) x += SPACING * (1 + (cols[i]?.group !== cols[i - 1]?.group ? GAP : 0));
  return x;
}

type Mode = 'grid' | 'live' | 'single';

function build(scene: Scene, time: UniformNode<'float'>, mode: Mode): Placed[] {
  const sparkMats = [sparkMaterial(3.2), sparkMaterial(1.5), sparkMaterial(0.8), sparkMaterial(0.4)];
  const shellMat = sparkMaterial(2.4);
  const placed: Placed[] = [];
  const total = columnX(COLUMNS.length - 1, COLUMNS);
  const rows = mode === 'single' ? [ROW_D] : mode === 'live' ? VARIANTS : [...VARIANTS, ROW_D];
  rows.forEach((v, row) => {
    const cols: readonly Column[] = mode === 'grid' ? (v.id === 'D' ? D_COLUMNS : COLUMNS) : [COLUMNS[0] as Column];
    cols.forEach((col, ci) => {
      const x = mode === 'grid' ? columnX(ci, cols) - total / 2 : mode === 'live' ? (row - 1) * SPACING * 1.6 : 0;
      const y = mode === 'grid' ? (row === 3 ? ROW_D_Y : (1 - row) * SPACING) : 0;
      const u = makeUniforms();
      const star = starMesh(u, time, row * 1.7 + ci * 0.3);
      const halo = haloSprite(u, time, row + ci);
      const sparks =
        v.id === 'B'
          ? sparkMats.map((m) => new Sprite(m as never))
          : v.id === 'D'
            ? SHELL.map(() => new Sprite(shellMat as never))
            : [];
      const newMaterial = lineMaterial();
      const oldMaterial = lineMaterial();
      const newLines = WAY_ANGLES.map(() => new Line(lineGeometry, newMaterial));
      const oldLines = OLD_ANGLES.map(() => new Line(lineGeometry, oldMaterial));
      scene.add(star, halo, ...sparks, ...newLines, ...oldLines);
      let timing: (t: number) => Timing;
      if (mode === 'grid') timing = () => col.timing(v.id);
      else if (v.id === 'D') {
        const cycle = ANSWER_AT + D_BURST + 3;
        timing = (t) => {
          const c = t % cycle;
          return { tw: c, tr: c < ANSWER_AT ? -1 : c - ANSWER_AT };
        };
      } else {
        timing = (t) => {
          const c = (t + row * 1.5) % 9;
          return { tw: c, tr: c < 6 ? -1 : c - 6 };
        };
      }
      placed.push({
        variant: v.id,
        u,
        star,
        halo,
        sparks,
        newLines,
        oldLines,
        newMaterial,
        oldMaterial,
        x,
        y,
        far: mode === 'grid' && col.group === 'far',
        scale: 1,
        timing,
      });
    });
  });
  return placed;
}

const orbitPoint = new Vector3();
function orbit(turn: number): Vector3 {
  // a tilted ellipse: passes in front of the star and behind it
  const a = Math.cos(turn);
  const b = Math.sin(turn);
  const ox = a;
  const oy = b * Math.cos(B_TILT);
  const oz = b * Math.sin(B_TILT);
  const c = Math.cos(B_ROLL);
  const s = Math.sin(B_ROLL);
  return orbitPoint.set(ox * c - oy * s, ox * s + oy * c, oz);
}

function apply(p: Placed, t: number): void {
  const { tw, tr } = p.timing(t);
  const s = state(p.variant, tw, tr);
  const R = RADIUS * p.scale;
  const u = p.u;
  u.gain.value = s.gain;
  u.contrast.value = s.contrast;
  u.flash.value = s.flash;
  u.glow.value = s.glow;
  u.rays.value = s.rays;
  u.haloK.value = s.haloK;
  u.rayK.value = s.rayK;
  u.ringProg.value = s.ringProg;
  u.ringAlpha.value = s.ringAlpha;
  u.ringR.value = s.ringR;
  u.shockR.value = s.shockR;
  u.shockA.value = s.shockA;
  p.star.position.set(p.x + s.jx * R, p.y + s.jy * R, 0);
  p.star.scale.setScalar(R);
  p.halo.position.set(p.x + s.hx * R, p.y + s.hy * R, 0);
  p.halo.scale.setScalar(R * KNOWLEDGE_STAR.haloRadii);
  if (p.variant === 'D') {
    const b = s.burstT / 0.5;
    p.sparks.forEach((sp, i) => {
      const dir = SHELL[i] as Vector3;
      const e = 1 - (1 - Math.min(Math.max(b, 0), 1)) ** 2;
      const live = s.burstT >= 0 && b < 1;
      sp.position.set(p.x + dir.x * R * (1.1 + 2.6 * e), p.y + dir.y * R * (1.1 + 2.6 * e), dir.z * R * (1.1 + 2.6 * e));
      sp.scale.setScalar(live ? R * 1.1 * (1 - b) : 0);
    });
  } else p.sparks.forEach((sp, i) => {
    const turn = s.sparkTurn - (i === 0 ? 0 : (B_MOTES[i - 1] as number));
    const at = orbit(turn).multiplyScalar(R * B_ORBIT);
    sp.position.set(p.x + at.x, p.y + at.y, at.z);
    sp.scale.setScalar(R * (i === 0 ? 1.7 : 1.5 - 0.3 * i) * s.spark);
  });
  p.newMaterial.opacity = WAY_ALPHA * Math.min(1, s.ways * 4);
  p.oldMaterial.opacity = s.oldAlpha;
  const set = (lines: Line[], angles: number[], lengths: number[], grow: number): void => {
    lines.forEach((line, i) => {
      const angle = angles[i] as number;
      const from = R * 0.98;
      const to = (lengths[i] as number) * R;
      line.position.set(p.x + Math.cos(angle) * from, p.y + Math.sin(angle) * from, 0);
      line.rotation.z = angle;
      line.scale.set(Math.max((to - from) * grow, 1e-4), 1, 1);
    });
  };
  set(p.newLines, WAY_ANGLES, WAY_LENGTHS, s.ways);
  set(p.oldLines, OLD_ANGLES, OLD_LENGTHS, 1);
}

// ---- page -----------------------------------------------------------------------------------------------
function caption(
  cls: string,
  text: string,
  camera: PerspectiveCamera,
  x: number,
  y: number,
  left?: boolean,
): HTMLElement {
  const at = new Vector3(x, y, 0).project(camera);
  const element = Object.assign(document.createElement('div'), { textContent: text, className: cls });
  element.style.left = left ? '12px' : `${String(((at.x + 1) / 2) * 100)}%`;
  element.style.top = `${String(((1 - at.y) / 2) * 100)}%`;
  return element;
}

function labels(mode: Mode, camera: PerspectiveCamera): void {
  const box = document.getElementById('labels');
  if (box === null) return;
  const items: HTMLElement[] = [];
  if (mode === 'live') {
    VARIANTS.forEach((v, row) => {
      items.push(caption('col', v.name, camera, (row - 1) * SPACING * 1.6, -SPACING * 0.62));
    });
  } else if (mode === 'grid') {
    const total = columnX(COLUMNS.length - 1, COLUMNS);
    [...VARIANTS, ROW_D].forEach((v, row) => {
      items.push(caption('row', v.name, camera, 0, row === 3 ? ROW_D_Y : (1 - row) * SPACING, true));
    });
    COLUMNS.forEach((c, i) => {
      items.push(caption('col', c.label, camera, columnX(i, COLUMNS) - total / 2, SPACING * 1.62));
    });
    D_COLUMNS.forEach((c, i) => {
      items.push(caption('col', c.label, camera, columnX(i, COLUMNS) - total / 2, ROW_D_Y + SPACING * 0.72));
    });
    const mid = (a: number, b: number): number => (columnX(a, COLUMNS) + columnX(b, COLUMNS)) / 2 - total / 2;
    items.push(caption('group', 'карточка пишется', camera, mid(0, 4), SPACING * 1.95));
    items.push(caption('group', 'карточка готова', camera, mid(5, 7), SPACING * 1.95));
    items.push(caption('group', 'после', camera, mid(8, 8), SPACING * 1.95));
    items.push(caption('group', 'издалека', camera, mid(9, 9), SPACING * 1.95));
  }
  box.replaceChildren(...items);
}

function statusText(tw: number, tr: number): string {
  if (tr >= D_BURST) return 'карточка готова';
  if (tr >= 0) return 'ответ пришёл: взрыв';
  if (tw < P50) return `пишется: круг ${String(Math.floor((tw / P50) * 100))} %`;
  return 'круг замкнулся, ответа ещё нет';
}

async function main(): Promise<void> {
  const live = QS.has('live');
  const single = QS.get('variant') === 'D';
  const mode: Mode = single ? 'single' : live ? 'live' : 'grid';
  const simple = QS.has('simple');
  const fixedAt = QS.has('at') ? Number(QS.get('at')) : null;
  const canvas = document.getElementById('sky');
  if (!(canvas instanceof HTMLCanvasElement)) return;
  const renderer = new WebGPURenderer({ canvas, antialias: false, forceWebGL: simple });
  await renderer.init();
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = EXPOSURE;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  const scene = new Scene();
  scene.background = new Color(SPACE_COLOUR);
  const camera = new PerspectiveCamera(8, 1, 1, 20000);
  const time = uniform(0);
  const placed = build(scene, time, mode);
  const half = Math.tan((4 * Math.PI) / 180);
  const fit = (): void => {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const aspect = w / h;
    renderer.setSize(w, h, false);
    camera.aspect = aspect;
    const wide = single ? 21 : live ? SPACING * 2.6 : (columnX(COLUMNS.length - 1, COLUMNS) + SPACING * 3.2) / 2;
    const tall = single ? 26 : live ? SPACING * 0.9 : SPACING * 2.8;
    const z = Math.max(wide / aspect, tall) / half;
    camera.position.set(mode === 'grid' ? SPACING * 0.5 : 0, mode === 'grid' ? -SPACING * 0.45 : 0, z);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    const perPixel = (2 * z * half) / h; // world units per CSS pixel at z = 0
    for (const p of placed) p.scale = p.far ? (FAR_PIXELS * perPixel) / 2 / RADIUS : 1;
    labels(mode, camera);
  };
  fit();
  new ResizeObserver(fit).observe(canvas);
  const chain = new FrameChain(renderer, scene, camera, simple ? 0 : 4);
  const fps = document.getElementById('fps');
  const status = document.getElementById('status');
  const frame = (t: number): void => {
    time.value = t;
    for (const p of placed) apply(p, t);
    const first = placed[0];
    if (single && status && first) {
      const { tw, tr } = first.timing(t);
      status.textContent = statusText(tw, tr);
    }
    chain.render();
  };
  if (QS.has('rec')) {
    // deterministic recording: frames are posted to the dev server (see vite.config.ts)
    const rate = Number(QS.get('fps') ?? 12);
    const count = Math.round(Number(QS.get('dur') ?? 8) * rate);
    // the canvas holds the frame presented by the previous callback: capture it, then draw the next one
    let i = 0;
    const posts: Promise<unknown>[] = [];
    await new Promise<void>((done) => {
      void renderer.setAnimationLoop(() => {
        if (i > 0) {
          const url = canvas.toDataURL('image/png');
          const name = `f${String(i - 1).padStart(4, '0')}.png`;
          posts.push(fetch(`/save?dir=rec&name=${name}`, { method: 'POST', body: url }));
        }
        if (i >= count) {
          void renderer.setAnimationLoop(null);
          done();
          return;
        }
        frame(i / rate);
        i++;
      });
    });
    await Promise.all(posts);
    document.title = 'rec-done';
    return;
  }
  const start = performance.now();
  let last = start;
  let frames = 0;
  let acc = 0;
  const win = window as unknown as { __frames: number; __ms: number };
  win.__frames = 0;
  void renderer.setAnimationLoop(() => {
    const now = performance.now();
    const t = fixedAt ?? (now - start) / 1000;
    acc += now - last;
    last = now;
    frames++;
    win.__frames++;
    if (acc > 1000) {
      win.__ms = acc / frames;
      if (fps) fps.textContent = `${(1000 / win.__ms).toFixed(0)} fps · ${simple ? 'WebGL 2' : 'WebGPU'}`;
      acc = 0;
      frames = 0;
    }
    frame(t);
  });
}

void main();
export type { Node };
