// Probe 027 (dev server only, never in a build): the look of the links between stars (F001 1.2). The author
// chose a combination (§132): the route of a question is a bright warm filament with running lights, the way
// under the cursor is a soft filament in the neighbour's colour, and the other ways are either motes flowing
// on the GPU (`flow`) or pale dashes scrolling along a faint ribbon (`dash`).
//
// `?scene=10|50|grid` (default 10), `?mode=flow|dash` (key M switches), `?simple` (WebGL 2, the phone's simple
// mode), `?links=none` (no links: the baseline of the cost), `?lights=off` (no running lights),
// `?route=filament` (the route drawn as the hover filament, §137).
// `window.__cost()` draws 300 frames back to back and returns the median cost of a frame.

import { uniform } from 'three/tsl';
import { ACESFilmicToneMapping, Color, PerspectiveCamera, Scene, WebGPURenderer } from 'three/webgpu';
import { Backdrop } from '../../src/engine/backdrop';
import { FrameChain } from '../../src/engine/frame';
import { EXPOSURE, SPACE_COLOUR } from '../../src/engine/look';
import { measureCost } from './cost';
import { CLUSTER_RADIUS } from './data';
import { Panel, type PanelConfig, type Pointer, type Shared, type WayMode } from './panel';

const FOV = 20;
const SINGLE_HEIGHT = CLUSTER_RADIUS * 1.9;
const PANEL_WIDTH = CLUSTER_RADIUS * 2.15;
const POINTER_SECONDS = 3;

const GRID: readonly { config: PanelConfig; caption: string }[] = [
  { config: { ways: 10, mode: 'flow', seed: 10 }, caption: '10 путей — поток частиц' },
  { config: { ways: 10, mode: 'dash', seed: 10 }, caption: '10 путей — бегущий пунктир' },
  { config: { ways: 50, mode: 'flow', seed: 50 }, caption: '50 путей — поток частиц' },
  { config: { ways: 50, mode: 'dash', seed: 50 }, caption: '50 путей — бегущий пунктир' },
];

function configs(params: URLSearchParams): { config: PanelConfig; caption: string }[] {
  const scene = params.get('scene') ?? '10';
  if (scene === 'grid') return [...GRID];
  const mode: WayMode = params.get('mode') === 'dash' ? 'dash' : 'flow';
  const ways = scene === '50' ? 50 : 10;
  return [{ config: { ways, mode, seed: ways }, caption: '' }];
}

function captions(box: HTMLElement, list: readonly { caption: string }[]): void {
  list.forEach((item, i) => {
    if (item.caption === '') return;
    const element = Object.assign(document.createElement('div'), { textContent: item.caption });
    element.className = 'caption';
    element.style.left = `${String(((i + 0.5) / list.length) * 100)}%`;
    box.append(element);
  });
}

async function startRenderer(
  canvas: HTMLCanvasElement,
  simple: boolean,
  ratio: number,
): Promise<WebGPURenderer> {
  const renderer = new WebGPURenderer({ canvas, antialias: false, forceWebGL: simple });
  await renderer.init();
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = EXPOSURE;
  renderer.setPixelRatio(ratio);
  return renderer;
}

/** The cursor and the key M. Returns what the cursor is doing now: its place, or null when it is idle. */
function watchInput(
  canvas: HTMLCanvasElement,
  panels: readonly Panel[],
  params: URLSearchParams,
  simple: boolean,
): (now: number) => Pointer | null {
  let pointer: (Pointer & { at: number }) | null = null;
  canvas.addEventListener('pointermove', (e) => {
    pointer = { x: e.clientX, y: e.clientY, at: performance.now() };
  });
  canvas.addEventListener('pointerleave', () => {
    pointer = null;
  });
  const first = panels[0];
  if (first !== undefined && panels.length === 1) {
    const hud = Object.assign(document.createElement('div'), { id: 'hud' });
    hud.textContent = describe(params, first.currentMode(), simple);
    document.body.append(hud);
    window.addEventListener('keydown', (e) => {
      if (e.key.toLowerCase() !== 'm') return;
      first.setMode(first.currentMode() === 'flow' ? 'dash' : 'flow');
      hud.textContent = describe(params, first.currentMode(), simple);
    });
  }
  return (now) => (pointer !== null && now - pointer.at < POINTER_SECONDS * 1000 ? pointer : null);
}

/** The camera looks at the row of `panels` panels from far enough to see them all side by side. */
function frame(camera: PerspectiveCamera, canvas: HTMLCanvasElement, panels: number): void {
  camera.aspect = canvas.clientWidth / canvas.clientHeight;
  const visible = Math.max(SINGLE_HEIGHT, (panels * PANEL_WIDTH) / camera.aspect);
  camera.position.set(0, 0, visible / 2 / Math.tan((FOV * Math.PI) / 360));
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

/** What the panels share, from the page's parameters. */
function sharedOf(params: URLSearchParams, simple: boolean, box: HTMLElement): Shared {
  return {
    time: uniform(0),
    simple,
    lights: params.get('lights') !== 'off',
    route: params.get('route') === 'filament' ? 'filament' : 'line',
    nearFix: params.get('near') !== 'old',
    links: params.get('links') !== 'none',
    box,
  };
}

async function main(): Promise<void> {
  const params = new URLSearchParams(location.search);
  const simple = params.has('simple');
  const canvas = document.getElementById('sky');
  const box = document.getElementById('labels');
  if (!(canvas instanceof HTMLCanvasElement) || box === null) return;
  const ratio = Math.min(window.devicePixelRatio, simple ? 1.25 : 2);
  const renderer = await startRenderer(canvas, simple, ratio);
  const scene = Object.assign(new Scene(), { background: new Color(SPACE_COLOUR) });
  const camera = new PerspectiveCamera(FOV, 1, 1, 20000);
  const backdrop = new Backdrop(simple ? 2000 : 6000);
  scene.add(backdrop.object);
  const list = configs(params);
  captions(box, list);
  const shared = sharedOf(params, simple, box);
  const panels = list.map(
    (item, i) => new Panel(scene, item.config, (i - (list.length - 1) / 2) * PANEL_WIDTH, shared),
  );
  const fit = (): void => {
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    frame(camera, canvas, list.length);
    backdrop.setPixelAngle((FOV * Math.PI) / 180 / (canvas.clientHeight * ratio));
  };
  fit();
  new ResizeObserver(fit).observe(canvas);
  const cursor = watchInput(canvas, panels, params, simple);
  const chain = new FrameChain(renderer, scene, camera, simple ? 0 : 4);
  const start = performance.now();
  let last = start;
  void renderer.setAnimationLoop(() => {
    const now = performance.now();
    const t = (now - start) / 1000;
    shared.time.value = t;
    const live = cursor(now);
    for (const panel of panels) panel.update(t, camera, canvas.clientWidth, canvas.clientHeight, live);
    backdrop.update((now - last) / 1000, camera.position);
    last = now;
    chain.render();
  });
  Object.assign(window, {
    __cost: (frames?: number) =>
      measureCost(renderer, { scene: params.get('scene') ?? '10', simple, links: shared.links }, frames),
  });
}

function describe(params: URLSearchParams, mode: WayMode, simple: boolean): string {
  const scene = params.get('scene') ?? '10';
  return `${scene} путей · ${mode === 'flow' ? 'поток частиц' : 'бегущий пунктир'}${simple ? ' · простой режим' : ''} · M — сменить`;
}

void main();
