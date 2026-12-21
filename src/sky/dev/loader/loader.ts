// Dev page of spec F002, task T07 (dev server only, never in a build): one star with the writing indicator
// (ring, strain, burst, flash), drawn by the product's own parts (`KnowledgeStars`, `WritingRing`, `strain.ts`)
// and the frame chain of the chosen tier. The press repeats a moment after the flash is gone.
//
// Query: `?p50=8` the median the ring walks by, seconds; `?answer=12` the card is ready after this many seconds,
// `?answer=fail` the writing fails after 4 s, none: no answer (the strain goes on); `?at=3` freezes the page at 3
// seconds after the press (a still for comparing with the probe's strip); `?tier=simple` WebGL 2 and the simple
// tier's chain; `?dim` the star is not yet visited (a foreign star: it flashes and stays dim); `?kind=links` the
// wait for links (T24): the strain at once, no ring, a quiet end (`?answer=` and `?answer=fail` work the same).

import {
  ACESFilmicToneMapping,
  Color,
  PerspectiveCamera,
  Scene,
  WebGPURenderer,
  type Renderer,
} from 'three/webgpu';
import { CardLoaders, LoaderPose } from '../../src/game/card/loaderPose';
import type { Star } from '../../src/game/sky/stars';
import { FIELD_OF_VIEW_DEG } from '../../src/game/camera/views';
import { FrameChain } from '../../src/engine/scene/frame';
import { KnowledgeStars, starRadius } from '../../src/engine/stars/knowledgeStars';
import { EXPOSURE, SPACE_COLOUR, TIER_LOOK, type TierLook } from '../../src/engine/core/look';
import { FrameClock } from '../../src/engine/meter/meter';
import { RevealBook } from '../../src/engine/core/ignition';
import { strainFlash, strainLevel } from '../../src/engine/core/strain';
import { requestWebGl, webGlRenderer } from '../../src/engine/platform/webgl';
import { WritingRing, type Locate } from '../../src/engine/card/writingRing';

const ID = 1;
const MS = 1000;
/** The failure of `?answer=fail`, seconds after the press. */
const FAIL_AT = 4;
/** How long the page waits after the indicator is gone before it presses again, ms. */
const REPEAT_AFTER = 1500;
/** How many star radii the view holds from edge to edge (the ring starts at 3 radii: 6 across, and room). */
const VIEW_RADII = 8.5;
const HALF_FOV = (FIELD_OF_VIEW_DEG * Math.PI) / 360;

const query = new URLSearchParams(location.search);
const number = (name: string): number | null => {
  const value = Number.parseFloat(query.get(name) ?? '');
  return Number.isFinite(value) ? value : null;
};

async function startRenderer(
  canvas: HTMLCanvasElement,
  simple: boolean,
): Promise<{ renderer: Renderer; hdr: boolean }> {
  if (!simple) {
    const gpu = new WebGPURenderer({ canvas, antialias: false });
    await gpu.init();
    return { renderer: gpu, hdr: true };
  }
  const grant = requestWebGl<WebGL2RenderingContext>(canvas);
  if (grant === null) throw new Error('No WebGL 2 context');
  const hdr = grant.halfFloat || grant.float;
  const options = { chain: hdr ? 'hdr' : 'rgba8', timeGpu: false } as const;
  return { renderer: await webGlRenderer(canvas, grant, options), hdr };
}

/** The camera that holds the whole ring in view whatever the window's shape. */
function fitCamera(
  canvas: HTMLCanvasElement,
  renderer: Renderer,
  camera: PerspectiveCamera,
  radius: number,
): void {
  renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
  camera.aspect = canvas.clientWidth / canvas.clientHeight;
  const half = (VIEW_RADII * radius) / 2 / Math.min(camera.aspect, 1);
  camera.position.set(0, 0, half / Math.tan(HALF_FOV));
  camera.updateProjectionMatrix();
}

/** The writing under way: pressed now, ended as the query says. */
function press(loaders: CardLoaders): number {
  const pressedAt = performance.now();
  loaders.begin(ID, pressedAt, query.get('kind') === 'links' ? null : (number('p50') ?? 8));
  const seconds = number('answer');
  if (query.get('answer') === 'fail') loaders.failed(ID, pressedAt + FAIL_AT * MS);
  else if (seconds !== null) loaders.ready(ID, pressedAt + seconds * MS);
  return pressedAt;
}

/** The one star, the ring and the frame chain of the tier, in a scene viewed from the camera that fits them. */
function stage(canvas: HTMLCanvasElement, renderer: Renderer, hdr: boolean, look: TierLook) {
  const star: Star = {
    id: ID,
    name: 'Star',
    kind: null,
    largeArea: null,
    generality: 500,
    position: [0, 0, 0],
    visited: query.get('dim') === null,
  };
  const radius = starRadius(star.generality);
  const stars = new KnowledgeStars(look.starSegments, new RevealBook());
  stars.show([star]);
  const ring = new WritingRing();
  const scene = new Scene();
  scene.background = new Color(SPACE_COLOUR);
  scene.add(stars.object, ring.object);
  const camera = new PerspectiveCamera(FIELD_OF_VIEW_DEG, 1, 0.5, 20_000);
  const chain = new FrameChain(renderer, scene, camera, look.msaaSamples, hdr ? 'hdr' : 'rgba8', look.bloom);
  const fit = (): void => {
    fitCamera(canvas, renderer, camera, radius);
  };
  fit();
  new ResizeObserver(fit).observe(canvas);
  return { stars, ring, chain, radius };
}

async function main(): Promise<void> {
  const canvas = document.getElementById('sky');
  const meter = document.getElementById('meter');
  if (!(canvas instanceof HTMLCanvasElement) || meter === null) return;
  const simple = query.get('tier') === 'simple';
  const look = TIER_LOOK[simple ? 'simple' : 'full'];
  const { renderer, hdr } = await startRenderer(canvas, simple);
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = EXPOSURE;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, look.maxPixelRatio));
  const { stars, ring, chain, radius } = stage(canvas, renderer, hdr, look);
  const at = number('at');
  const loaders = new CardLoaders();
  const pose = new LoaderPose();
  const locate: Locate = (_id, into) => {
    into.x = 0;
    into.y = 0;
    into.z = 0;
    into.radius = radius;
    return true;
  };
  let pressedAt = press(loaders);
  let gone: number | null = null;
  const clock = new FrameClock((stats) => {
    const tier = simple ? 'WebGL 2, simple tier' : 'WebGPU, full tier';
    const still = at === null ? '' : `\nfrozen at ${String(at)} s`;
    meter.textContent = `${tier}\nframe ${stats.frameMs.toFixed(1)} ms, cost ${stats.costMs.toFixed(2)} ms${still}`;
  });
  void renderer.setAnimationLoop((time: number) => {
    const seconds = clock.tick(time);
    const now = at === null ? performance.now() : pressedAt + at * MS;
    loaders.prune(now);
    ring.update(loaders, now, locate);
    if (loaders.count > 0) {
      loaders.poseOf(0, now, pose);
      stars.strain(0, strainLevel(pose), strainFlash(pose));
    } else {
      stars.strain(0, 0, 0);
      gone ??= performance.now();
      if (at === null && performance.now() - gone > REPEAT_AFTER) {
        pressedAt = press(loaders);
        gone = null;
      }
    }
    stars.update(seconds);
    const before = performance.now();
    chain.render();
    clock.cost(time, performance.now() - before);
  });
}

void main();
