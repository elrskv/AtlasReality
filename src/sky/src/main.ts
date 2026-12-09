// The assembly: the only module that knows every layer. It creates the parts, passes each its
// dependencies and starts them (frontend standard, section 4). No logic lives here.

import { createAtlasApi } from './api/client';
import { detectAbilities } from './engine/abilities';
import { Engine } from './engine/engine';
import { Boot } from './game/boot';
import { FrameMeter } from './game/frameStats';
import { layoutSky, startView } from './game/layout';
import type { Clock } from './game/ports';
import { chooseTier, type QualityTier } from './game/quality';
import { mountUi } from './ui/mount';

const element = <T extends HTMLElement>(id: string, type: new () => T): T => {
  const found = document.getElementById(id);
  if (!(found instanceof type)) throw new Error(`#${id} is missing from index.html`);
  return found;
};

/** Frames drawn back to back by the meter's «замерить». */
const MEASURED_FRAMES = 30;

const browserClock: Clock = {
  now: () => Date.now(),
  wait: (ms) =>
    new Promise((resolve) => {
      setTimeout(resolve, ms);
    }),
};

/** Create the renderer and build its shaders; on failure free what was made and return `null`. */
async function startEngine(tier: QualityTier, meter: FrameMeter, timeGpu: boolean): Promise<Engine | null> {
  let engine: Engine | null = null;
  try {
    engine = await Engine.create(
      element('sky', HTMLCanvasElement),
      { tier, timeGpu },
      {
        update: () => undefined,
        reportFrame: (stats) => {
          meter.report(stats);
        },
      },
    );
    await engine.prepare();
    return engine;
  } catch (error: unknown) {
    console.error('The renderer failed to start:', error);
    engine?.dispose();
    return null;
  }
}

async function main(): Promise<void> {
  const query = new URLSearchParams(window.location.search);
  const api = createAtlasApi({ dryRun: query.has('dry'), fetch: window.fetch.bind(window) });
  const boot = new Boot(api, browserClock);
  const meter = new FrameMeter();

  mountUi(element('overlay', HTMLDivElement), {
    phase: boot.phase,
    tier: boot.tier,
    frameStats: meter.stats,
    measurement: meter.measurement,
    measure: () => {
      meter.measure().catch((error: unknown) => {
        console.warn('The frame could not be measured:', error);
      });
    },
    problem: boot.problem,
    showMeter: query.has('meter'),
  });

  const skyLoaded = boot.loadSky();
  const choice = chooseTier(query.get('tier'), await detectAbilities());
  if (!choice.supported) {
    boot.graphicsUnsupported();
    return;
  }
  const engine = await startEngine(choice.tier, meter, query.has('meter'));
  if (engine === null) {
    boot.graphicsFailed();
    return;
  }
  meter.attach(() => engine.measureFrame(MEASURED_FRAMES));
  boot.graphicsReady(engine.tier);
  engine.start();
  await skyLoaded;
  const sky = boot.sky.value;
  if (sky === null) return;
  const layout = layoutSky(sky);
  engine.showSky(layout);
  engine.setView(startView(layout, query.get('view') === 'star' ? 'star' : 'sky'));
}

main().catch((error: unknown) => {
  console.error('The sky failed to start:', error);
});
