// Probe 021: the ceiling of the picture on the web. One static scene, no service, no database.
import * as THREE from 'three/webgpu';
import { pass, uniform, renderOutput, screenUV, float, smoothstep, vec2, vec4, vec3, mrt, output, velocity, texture } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { dof } from 'three/addons/tsl/display/DepthOfFieldNode.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
import { traa } from 'three/addons/tsl/display/TRAANode.js';
import { lensflare } from 'three/addons/tsl/display/LensflareNode.js';
import { lensDirt } from 'three/addons/tsl/display/lensDirt.js';
import { chromaticAberration } from 'three/addons/tsl/display/ChromaticAberrationNode.js';
import { film } from 'three/addons/tsl/display/FilmNode.js';
import { pickTier } from './tier';
import { createBackgroundStars } from './stars';
import { makeNebulaTexture, makeNebulaTextureGPU, nebulaOver } from './nebula';
import { createSun } from './sun';
import { loadCompass, makeEnvironment, makeNebulaEnvironment } from './compass';
import { makeDirtTexture } from './lens';
import { createConstellation, placeLabels, pick } from './constellation';
import { InertialCamera } from './camera';
import { FrameMeter } from './meter';

const tier = pickTier();
const t0 = performance.now();
const hudLine = document.getElementById('hud-line')!;
const hudMore = document.getElementById('hud-more')!;
document.querySelectorAll<HTMLAnchorElement>('#hud-buttons a').forEach((a) => a.classList.toggle('active', a.dataset.tier === tier.name));

async function main() {
  const canvas = document.getElementById('sky') as HTMLCanvasElement;
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: false, forceWebGL: tier.forceWebGL, trackTimestamp: !tier.forceWebGL });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, tier.maxPixelRatio));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  if (tier.shadows) {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
  }
  await renderer.init();
  const backend = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'WebGPU' : 'WebGL 2';
  const gpuTimer = !tier.forceWebGL && renderer.hasFeature('timestamp-query');

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x000000);
  const camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.5, 4000);

  // Background stars (GPU compute).
  const stars = createBackgroundStars(tier.backgroundStars, 1500);
  scene.add(stars.object);
  renderer.compute(stars.init);

  // Procedural star with corona.
  const sun = createSun(10, tier.sunSegments);
  scene.add(sun.group);
  if (tier.shadows) {
    sun.light.castShadow = true;
    sun.light.shadow.mapSize.set(1024, 1024);
    sun.light.shadow.camera.near = 8;
    sun.light.shadow.camera.far = 120;
    sun.light.shadow.bias = -0.0008;
    sun.light.shadow.normalBias = 0.02;
    sun.light.shadow.radius = 3;
  }
  // Temporal anti-aliasing reprojects by velocity; the empty sky has none, so a far black sphere gives the
  // background pixels the camera's motion.
  if (tier.traa) {
    const sky = new THREE.Mesh(new THREE.SphereGeometry(3000, 32, 16), new THREE.MeshBasicNodeMaterial({ color: 0x000000, side: THREE.BackSide }));
    scene.add(sky);
  }

  // Constellation of fake named stars with labels.
  const named = createConstellation(scene, document.getElementById('labels')!);

  // Loaded PBR model with image-based lighting.
  const compassPos = new THREE.Vector3(27, 5, 21);
  scene.environment = makeEnvironment(renderer, new THREE.Vector3().sub(compassPos));
  scene.environmentIntensity = 2.2;
  const compass = await loadCompass(9);
  compass.position.copy(compassPos);
  scene.add(compass);

  // Nebula volume texture (CPU, once).
  const tNoise = performance.now();
  const nebulaTex = backend === 'WebGPU' ? makeNebulaTextureGPU(renderer, tier.nebulaVoxels) : makeNebulaTexture(tier.nebulaVoxels);
  const noiseMs = performance.now() - tNoise;

  // Frame: scene pass -> nebula -> depth of field -> bloom -> tone mapping (AgX) -> output.
  const pipeline = new THREE.RenderPipeline(renderer);
  const scenePass = pass(scene, camera, { samples: tier.msaaSamples });
  if (tier.traa) scenePass.setMRT(mrt({ output, velocity }));
  const color = scenePass.getTextureNode('output');
  const viewZ = scenePass.getViewZNode();
  const tLight = performance.now();
  const nebula = nebulaOver(color, viewZ, {
    renderer, tex: nebulaTex, steps: tier.nebulaSteps, sunPos: sun.group.position, detail: tier.nebulaDetail,
    light: tier.nebulaLight, haze: tier.haze && tier.nebulaLight, lightVoxels: 128, temporal: tier.traa,
  });
  const lightMs = performance.now() - tLight;

  // Probe 022: the model is lit by the nebula itself.
  const env = tier.nebulaEnv ? makeNebulaEnvironment(renderer, nebula.march, compassPos, sun.group.position) : null;
  if (env) {
    env.update();
    scene.environment = env.texture;
    scene.environmentIntensity = 1.0;
    env.gain.value = 10.0;
  }

  const focus = uniform(40);
  const farBlur = uniform(6);   // far things are treated as this far behind the focus: a little blur, not bokeh
  const focalLength = uniform(60);
  const bokeh = uniform(3.0);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let image: any = nebula.node;
  if (tier.traa) image = traa(image, scenePass.getTextureNode('depth'), scenePass.getTextureNode('velocity'), camera);
  if (tier.depthOfField) {
    const capped = viewZ.max(focus.add(farBlur).negate());
    image = dof(nebula.node, capped, focus, focalLength, bokeh);
  }
  const glow = bloom(image, 0.3, 0.25, 1.0);
  const vignette = smoothstep(float(1.15), float(0.35), screenUV.sub(0.5).length().mul(1.6)).mul(0.35).add(0.65);
  // Handles for tuning by eye from the console.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let out: any = vec4(image.add(glow).rgb.mul(vignette), 1);
  // Probe 022: lens effects. Ghosts of bright light mirrored through the centre, dirt on the lens lit by the
  // bloom, colour fringes towards the edges, film grain.
  const lensCtl = { flare: uniform(0.3), dirt: uniform(0.3), fringe: uniform(0.0), grain: uniform(0.05) };
  if (tier.lens) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const flare: any = lensflare(glow, {
      ghostTint: vec3(0.9, 0.85, 1.0), threshold: float(0.35), ghostSamples: float(5), ghostSpacing: float(0.3), ghostAttenuationFactor: float(22),
    });
    const dirt = lensDirt(glow, texture(makeDirtTexture()), lensCtl.dirt);
    out = vec4(image.add(glow).add(flare.mul(lensCtl.flare)).add(dirt).rgb.mul(vignette), 1);
  }
  if (tier.fxaa) {
    pipeline.outputColorTransform = false;
    out = fxaa(renderOutput(out));
  } else if (tier.lens) {
    pipeline.outputColorTransform = false;
    out = film(chromaticAberration(renderOutput(out), lensCtl.fringe, vec2(0.5, 0.5), float(1.02)), lensCtl.grain);
  }
  pipeline.outputNode = out;

  // Camera and interaction.
  const rig = new InertialCamera(camera, canvas);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const glowNode: any = glow;
  rig.flyTo(compassPos.clone().lerp(new THREE.Vector3(), 0.3), 62);
  (window as unknown as { __atlas: unknown }).__atlas = { renderer, rig, nebula: nebula.controls, glow: glowNode, focus, farBlur, focalLength, bokeh, sun, camera, env, lens: lensCtl, compass };
  let current = 0;
  let hovered = -1;
  rig.onHover = (x, y) => { hovered = pick(named, camera, window.innerWidth, window.innerHeight, x, y); };
  rig.onTap = (x, y) => {
    const i = pick(named, camera, window.innerWidth, window.innerHeight, x, y);
    if (i >= 0) { current = i; rig.flyTo(named[i].position, i === 0 ? 70 : 34); }
  };

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight, false);
  });

  // Frame-time readout and the benchmark.
  const meter = new FrameMeter();
  let bench: { start: number; samples: number[] } | null = null;
  const BENCH_S = 15;
  const startBench = () => { bench = { start: performance.now(), samples: [] }; };
  document.getElementById('bench')!.addEventListener('click', startBench);
  if (new URLSearchParams(location.search).has('bench')) setTimeout(startBench, 1500);

  let last = performance.now();
  let firstFrameMs = 0;
  let frame = 0;
  let gpuMs = NaN;
  let resolving = false;
  const describe = () => [
    `звёзд фона ${tier.backgroundStars.toLocaleString('ru')} (расчёт на GPU)`,
    `туманность: ${tier.nebulaSteps} шагов луча, объём ${tier.nebulaVoxels}³ (${backend === 'WebGPU' ? 'расчёт на GPU' : `${noiseMs.toFixed(0)} мс на CPU`})`,
    `${tier.msaaSamples ? `MSAA ${tier.msaaSamples}×` : tier.traa ? 'TRAA' : 'FXAA'} · ${tier.depthOfField ? 'глубина резкости · ' : ''}bloom · ACES`,
    ...(tier.name === 'max' ? [[
      tier.nebulaLight ? `свет сквозь пыль (объём света 128³, ${lightMs.toFixed(0)} мс)` : '',
      tier.haze ? 'лучи в дымке' : '', tier.nebulaEnv ? 'туманность светит на модель' : '',
      tier.shadows ? 'тени' : '', tier.traa ? 'TRAA' : '', tier.lens ? 'линза' : '',
    ].filter(Boolean).join(' · ')] : []),
    `первый кадр через ${(firstFrameMs / 1000).toFixed(1)} с после старта`,
  ].join('\n');

  // Frames drawn by hand (frame cost, shots) must advance three's frame counter the way its animation loop
  // does; otherwise passes that update once per frame (the scene pass) are not redrawn.
  const nextFrame = () => {
    const r = renderer as unknown as { _nodes: { nodeFrame: { update(): void; frameId: number } }; info: { reset(): void; frame: number } };
    r.info.reset();
    r._nodes.nodeFrame.update();
    r.info.frame = r._nodes.nodeFrame.frameId;
  };
  const step = (dt: number, now: number) => {
    rig.update(dt);
    compass.rotation.y += dt * 0.12;
    compass.rotation.x = Math.sin(now * 0.0002) * 0.25;
    camera.updateMatrixWorld();
    stars.object.rotation.y += dt * 0.0012; // the sky turns very slowly on its own
    nebula.controls.update(camera, frame);
    if (env && frame % 12 === 0) env.update(); // the gas moves slowly: the model's light is redrawn every 12 frames
    focus.value = camera.position.distanceTo(rig.target);
    placeLabels(named, camera, window.innerWidth, window.innerHeight, current, hovered);
    pipeline.render();
  };

  // Cost of a frame without waiting for the screen: frames drawn back to back, each waits for the GPU
  // to finish. Works in a background tab too, where the browser gives the page almost no frames.
  const waitGpu = async () => {
    const b = renderer.backend as unknown as { device?: GPUDevice; gl?: WebGL2RenderingContext };
    if (b.device) { await b.device.queue.onSubmittedWorkDone(); return; }
    const gl = b.gl!;
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  };
  const frameCost = async (frames = 240) => {
    renderer.setAnimationLoop(null);
    const samples: number[] = [];
    for (let i = 0; i < frames + 20; i++) {
      const t = performance.now();
      rig.tour((i / (frames + 20)) * BENCH_S, BENCH_S);
      nextFrame();
      step(1 / 60, t);
      await waitGpu();
      if (i >= 20) samples.push(performance.now() - t);
    }
    renderer.setAnimationLoop(loop);
    const r = FrameMeter.summary(samples);
    const report = { kind: 'cost', tier: tier.name, backend, width: renderer.domElement.width, height: renderer.domElement.height, ...r };
    console.log('[cost]', JSON.stringify(report));
    hudMore.textContent = describe() + `
цена кадра (${r.frames} подряд): среднее ${r.avg} мс · p95 ${r.p95} · худший ${r.max}`;
    return report;
  };
  document.getElementById('cost')!.addEventListener('click', () => { void frameCost(); });
  (window as unknown as { __cost: unknown }).__cost = frameCost;
  // Dev only: render one frame and send it to the dev server (see vite.config.ts).
  (window as unknown as { __shot: unknown }).__shot = async (name: string, warm = 90) => {
    // A background tab shows stale canvas frames, so the frame is drawn into a render target and read back.
    renderer.setAnimationLoop(null);
    for (let i = 0; i < warm; i++) { nextFrame(); step(1 / 30, performance.now()); }
    const w = renderer.domElement.width, h = renderer.domElement.height;
    // The pipeline already writes tone-mapped sRGB values; a plain (non-sRGB) target stores them as they are.
    const rt = new THREE.RenderTarget(w, h, { type: THREE.UnsignedByteType });
    renderer.setRenderTarget(rt);
    nextFrame();
    step(1 / 30, performance.now());
    renderer.setRenderTarget(null);
    const raw = (await renderer.readRenderTargetPixelsAsync(rt, 0, 0, w, h)) as Uint8Array;
    const px = new Uint8ClampedArray(w * h * 4);
    px.set(raw.subarray(0, w * h * 4));
    rt.dispose();
    renderer.setAnimationLoop(loop);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d')!;
    const img = new ImageData(px, w, h);
    if (backend === 'WebGPU') g.putImageData(img, 0, 0);
    else { // WebGL reads bottom-up
      const tmp = document.createElement('canvas'); tmp.width = w; tmp.height = h; tmp.getContext('2d')!.putImageData(img, 0, 0);
      g.translate(0, h); g.scale(1, -1); g.drawImage(tmp, 0, 0);
    }
    const url = c.toDataURL('image/png');
    return (await fetch(`./__shot?name=${encodeURIComponent(name)}`, { method: 'POST', body: url })).text();
  };

  const loop = () => {
    const now = performance.now();
    const dt = (now - last) / 1000;
    last = now;
    frame++;

    if (bench) {
      const t = (now - bench.start) / 1000;
      if (t < BENCH_S) {
        rig.tour(t, BENCH_S);
        if (t > 1) bench.samples.push(dt * 1000);
      } else {
        const r = FrameMeter.summary(bench.samples);
        const report = { tier: tier.name, backend, width: renderer.domElement.width, height: renderer.domElement.height, gpuMs: Number(gpuMs.toFixed(2)), ...r };
        console.log('[bench]', JSON.stringify(report));
        hudMore.textContent = describe() + `\nзамер ${BENCH_S} с: среднее ${r.avg} мс · p95 ${r.p95} · p99 ${r.p99} · худший ${r.max}`;
        (window as unknown as { __bench: unknown }).__bench = report;
        bench = null;
      }
    }

    step(dt, now);
    if (frame === 1) { firstFrameMs = performance.now() - t0; hudMore.textContent = describe(); }
    meter.add(dt * 1000);

    if (gpuTimer && !resolving && frame % 10 === 0) {
      resolving = true;
      renderer.resolveTimestampsAsync('render').then((ms) => { if (typeof ms === 'number' && ms > 0) gpuMs = ms; }).finally(() => { resolving = false; });
    }
    if (frame % 15 === 0) {
      const s = meter.recent();
      const w = renderer.domElement.width, h = renderer.domElement.height;
      hudLine.textContent = `${backend} · ${{ full: 'полный', simple: 'простой', max: 'максимум' }[tier.name]} · ${w}×${h} · кадр ${s.avg.toFixed(1)} мс (${(1000 / s.avg).toFixed(0)} к/с), p95 ${s.p95.toFixed(1)}`
        + (Number.isFinite(gpuMs) ? ` · GPU ${gpuMs.toFixed(1)} мс` : '');
    }
  };
  renderer.setAnimationLoop(loop);
}

main().catch((e) => {
  console.error(e);
  hudLine.textContent = 'ошибка: ' + (e instanceof Error ? e.message : String(e));
});
