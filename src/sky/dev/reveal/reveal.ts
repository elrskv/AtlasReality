// Probe 025 (dev server only, never in a build): how a knowledge star is revealed on the first visit
// (section 112). Three variants, each an unvisited look and a transition. `/dev/reveal/` lays every variant
// out as a row of moments since the entry; `?live` shows one star per variant, entering every few seconds.
// Thrown away once the author has chosen; the chosen variant is written into the product by F001 1.1.

import {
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
  ACESFilmicToneMapping,
  AdditiveBlending,
  Color,
  Mesh,
  MeshBasicNodeMaterial,
  PerspectiveCamera,
  Scene,
  SphereGeometry,
  Sprite,
  SpriteNodeMaterial,
  WebGPURenderer,
  type Node,
  type UniformNode,
} from 'three/webgpu';
import { FrameChain } from '../../src/engine/frame';
import { EXPOSURE, KNOWLEDGE_STAR, SPACE_COLOUR, STAR_TEMPERATURE } from '../../src/engine/look';
import { plasma } from '../../src/engine/plasma';

type Variant = 'ignite' | 'flash' | 'front';
const VARIANTS: readonly { id: Variant; name: string }[] = [
  { id: 'ignite', name: 'А. Разгорание' },
  { id: 'flash', name: 'Б. Вспышка и волна' },
  { id: 'front', name: 'В. Фронт горения' },
];
/** Seconds since the entry for each column of the grid; before 0 the star is not yet visited. */
const MOMENTS = [-1, 0.15, 0.35, 0.6, 0.9, 1.3, 4];
const RADIUS = 6;
const SPACING = 44;
const DIM = KNOWLEDGE_STAR.dimBrightness;
const BURN = 1.3;
const DIM_CONTRAST = 0.45;
/** How long a live star waits between entries, seconds. */
const LIVE_CYCLE = 5;

interface Look {
  /** Surface luminance, pattern contrast, extra white light, glow and rays (0–1+), a ring in the halo. */
  gain: Node<'float'>;
  contrast: Node<'float'>;
  flash: Node<'float'>;
  glow: Node<'float'>;
  rays: Node<'float'>;
  ring: Node<'float'>;
}

const bump = (p: Node<'float'>, at: number, width: number): Node<'float'> =>
  exp(p.sub(at).div(width).pow(2).negate());

/** What a star looks like `p` seconds after the entry (p < 0: not visited yet), by variant. */
function look(variant: Variant, p: Node<'float'>, time: Node<'float'>, d: Node<'float'>): Look {
  const after = p.greaterThan(0).select(float(1), float(0));
  if (variant === 'ignite') {
    // A banked fire that catches: brightness climbs with an overshoot, the rays grow out.
    const k = smoothstep(0, 1.3, p);
    const over = bump(p, 0.75, 0.3).mul(after);
    return {
      gain: mix(float(DIM), float(BURN), k).add(over.mul(1.1)),
      contrast: mix(float(DIM_CONTRAST), float(1), k),
      flash: float(0),
      glow: mix(float(0.6), float(1), k).add(over.mul(0.8)),
      rays: mix(float(0.35), float(1), k).add(over),
      ring: float(0),
    };
  }
  if (variant === 'flash') {
    // A white flash and a wave running out through the halo; the star is burning almost at once.
    const k = smoothstep(0.05, 0.45, p);
    const flash = exp(p.mul(-5)).mul(after);
    return {
      gain: mix(float(DIM), float(BURN), k),
      contrast: mix(float(DIM_CONTRAST), float(1), k),
      flash: flash.mul(3.5),
      glow: mix(float(0.6), float(1), k).add(flash.mul(2)),
      rays: mix(float(0.35), float(1), k).add(flash.mul(1.5)),
      ring: exp(p.mul(-1.6)).mul(after),
    };
  }
  // A front of burning sweeps over the ball from one side, its edge bright; the halo follows. Before the
  // entry the star smoulders: its light rises and falls slowly.
  const front = mix(float(1.15), float(-1.15), smoothstep(0, 1.2, p));
  const burnt = smoothstep(front.sub(0.04), front.add(0.04), d);
  const edge = exp(d.sub(front).div(0.07).pow(2).negate()).mul(after);
  const k = smoothstep(0.5, 1.5, p);
  const smoulder = sin(time.mul(2.1)).mul(0.12).mul(float(1).sub(after)).add(1);
  return {
    gain: mix(float(DIM).mul(smoulder), float(BURN), burnt).add(edge.mul(2.2)),
    contrast: mix(float(DIM_CONTRAST), float(1), burnt),
    flash: float(0),
    glow: mix(float(0.6), float(1), k),
    rays: mix(float(0.35), float(1), k),
    ring: float(0),
  };
}

const AXIS = vec3(-0.62, 0.48, 0.62).normalize();

function star(variant: Variant, p: UniformNode<'float'>, time: UniformNode<'float'>, seed: number): Mesh {
  const tint = vec3(...STAR_TEMPERATURE.middle);
  const l = look(variant, p, time, normalLocal.dot(AXIS));
  const surface = plasma({
    normal: normalLocal,
    normalView,
    toCamera: positionViewDirection,
    flow: time.mul(KNOWLEDGE_STAR.plasmaSpeed),
    seed: float(seed),
    colour: tint,
    contrast: l.contrast,
  });
  const material = new MeshBasicNodeMaterial();
  material.colorNode = vec4(surface.mul(l.gain).add(vec3(1, 0.85, 0.7).mul(l.flash)), 1);
  const mesh = new Mesh(new SphereGeometry(1, 48, 24), material);
  mesh.scale.setScalar(RADIUS);
  return mesh;
}

function halo(variant: Variant, p: UniformNode<'float'>, time: UniformNode<'float'>, phase: number): Sprite {
  const l = look(variant, p, time, float(0));
  const q = uv().sub(0.5).mul(2);
  const r = q.length();
  const breath = sin(time.mul(1.1).add(phase)).mul(0.12).add(1);
  const shiver = sin(time.mul(2.3).add(phase * 3))
    .mul(0.3)
    .add(1);
  const glow = exp(r.mul(-11).div(breath));
  const rayX = exp(q.y.abs().mul(-140)).mul(exp(q.x.abs().mul(-6.4).mul(shiver)));
  const rayY = exp(q.x.abs().mul(-140)).mul(exp(q.y.abs().mul(-6.4).mul(shiver)));
  const ringAt = float(0.12).add(float(1).sub(l.ring).mul(0.8));
  const ring = exp(r.sub(ringAt).div(0.035).pow(2).negate()).mul(l.ring).mul(1.4);
  const light = glow.mul(l.glow).add(max(rayX, rayY).mul(l.rays)).add(ring);
  const material = new SpriteNodeMaterial();
  material.colorNode = vec4(
    vec3(...STAR_TEMPERATURE.middle)
      .mul(light)
      .mul(2.6),
    1,
  );
  material.transparent = true;
  material.depthWrite = false;
  material.blending = AdditiveBlending;
  // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment -- the WebGPU material of a Sprite, as in knowledgeStars.ts.
  const sprite = new Sprite(material);
  sprite.scale.setScalar(RADIUS * KNOWLEDGE_STAR.haloRadii);
  return sprite;
}

interface Placed {
  phase: UniformNode<'float'>;
  /** Fixed moment, or null for a live star that enters every LIVE_CYCLE seconds, `offset` apart. */
  moment: number | null;
  offset: number;
}

function build(scene: Scene, time: UniformNode<'float'>, live: boolean): Placed[] {
  const placed: Placed[] = [];
  const columns = live ? [null] : MOMENTS;
  VARIANTS.forEach((variant, row) => {
    columns.forEach((moment, column) => {
      const phase = uniform(moment ?? -1);
      const x = (column - (columns.length - 1) / 2) * SPACING;
      const y = ((VARIANTS.length - 1) / 2 - row) * SPACING;
      const s = star(variant.id, phase, time, row * 1.7 + column * 0.3);
      const h = halo(variant.id, phase, time, row + column);
      s.position.set(x, y, 0);
      h.position.set(x, y, 0);
      scene.add(s, h);
      placed.push({ phase, moment, offset: row * 0.4 });
    });
  });
  return placed;
}

function labels(live: boolean): void {
  const rows = document.getElementById('rows');
  const cols = document.getElementById('cols');
  if (rows === null || cols === null) return;
  rows.style.gridTemplateRows = `repeat(${String(VARIANTS.length)}, 1fr)`;
  rows.replaceChildren(
    ...VARIANTS.map((v) => Object.assign(document.createElement('div'), { textContent: v.name })),
  );
  if (live) return;
  cols.style.gridTemplateColumns = `repeat(${String(MOMENTS.length)}, 1fr)`;
  cols.replaceChildren(
    ...MOMENTS.map((m) =>
      Object.assign(document.createElement('div'), {
        textContent: m < 0 ? 'до входа' : m > 3 ? 'горит' : `${String(m)} с`,
      }),
    ),
  );
}

async function main(): Promise<void> {
  const live = new URLSearchParams(location.search).has('live');
  const canvas = document.getElementById('sky');
  if (!(canvas instanceof HTMLCanvasElement)) return;
  const renderer = new WebGPURenderer({ canvas, antialias: false });
  await renderer.init();
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = EXPOSURE;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  const scene = new Scene();
  scene.background = new Color(SPACE_COLOUR);
  const camera = new PerspectiveCamera(8, 1, 1, 20000);
  const wide = live ? SPACING * 1.4 : SPACING * MOMENTS.length * 0.5;
  const fit = (): void => {
    const aspect = canvas.clientWidth / canvas.clientHeight;
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    camera.aspect = aspect;
    camera.position.set(0, 0, Math.max(wide / aspect, SPACING * 1.6) / Math.tan((4 * Math.PI) / 180) + 20);
    camera.updateProjectionMatrix();
  };
  fit();
  new ResizeObserver(fit).observe(canvas);
  const time = uniform(0);
  const placed = build(scene, time, live);
  labels(live);
  const chain = new FrameChain(renderer, scene, camera, 4);
  const start = performance.now();
  void renderer.setAnimationLoop(() => {
    const t = (performance.now() - start) / 1000;
    time.value = t;
    for (const p of placed) {
      p.phase.value = p.moment ?? ((t + p.offset) % LIVE_CYCLE) - 1.5;
    }
    chain.render();
  });
}

void main();
