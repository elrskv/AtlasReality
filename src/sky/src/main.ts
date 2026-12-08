// The assembly: the only module that knows every layer. It creates the parts, passes each its
// dependencies and starts them (frontend standard, section 4). No logic lives here.

import { createAtlasApi } from './api/client';
import { detectAbilities } from './engine/abilities';
import { Engine } from './engine/engine';
import { Boot } from './game/boot';
import { FrameMeter } from './game/frameStats';
import type { Clock } from './game/ports';
import { chooseTier } from './game/quality';
import { mountUi } from './ui/mount';

const element = <T extends HTMLElement>(id: string, type: new () => T): T => {
  const found = document.getElementById(id);
  if (!(found instanceof type)) throw new Error(`#${id} is missing from index.html`);
  return found;
};

const browserClock: Clock = {
  now: () => Date.now(),
  wait: (ms) =>
    new Promise((resolve) => {
      setTimeout(resolve, ms);
    }),
};

async function main(): Promise<void> {
  const query = new URLSearchParams(window.location.search);
  const api = createAtlasApi({ dryRun: query.has('dry'), fetch: window.fetch.bind(window) });
  const boot = new Boot(api, browserClock);
  const meter = new FrameMeter();

  mountUi(element('overlay', HTMLDivElement), {
    phase: boot.phase,
    tier: boot.tier,
    frameStats: meter.stats,
    problem: boot.problem,
    showMeter: query.has('meter'),
  });

  const skyLoaded = boot.loadSky();
  const choice = chooseTier(query.get('tier'), await detectAbilities());
  if (!choice.supported) {
    boot.graphicsUnsupported();
    return;
  }
  try {
    const engine = await Engine.create(element('sky', HTMLCanvasElement), choice.tier, {
      update: () => undefined,
      reportFrame: (stats) => {
        meter.report(stats);
      },
    });
    await engine.prepare();
    boot.graphicsReady(engine.tier);
    engine.start();
  } catch (error: unknown) {
    console.error('The renderer failed to start:', error);
    boot.graphicsFailed();
    return;
  }
  await skyLoaded;
}

main().catch((error: unknown) => {
  console.error('The sky failed to start:', error);
});
