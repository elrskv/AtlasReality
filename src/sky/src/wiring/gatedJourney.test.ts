import { describe, expect, it } from 'vitest';
import { CameraRig } from '../game/camera/camera';
import { Journey } from '../game/journey/journey';
import type { RevealPhase } from '../game/reveal/answerReveal';
import { RevealGate } from '../game/reveal/revealGate';
import { RouteChoice } from '../game/sky/routeChoice';
import { StarStore } from '../game/sky/stars';
import { knowledgeView, starInfo, stubApi } from '../game/core/testing';
import { ok } from '../game/core/result';
import { skyOrbit } from '../game/camera/views';
import { gatedJourney } from './gatedJourney';

function bench(phase: RevealPhase) {
  const camera = new CameraRig(skyOrbit([]));
  const journey = new Journey(
    stubApi({
      fly: (to) =>
        Promise.resolve(
          ok({ trail: { standingAt: to, cameFrom: null }, knowledge: knowledgeView(to), firstVisit: false }),
        ),
    }),
    new StarStore(),
    camera,
    { arrive: () => undefined },
    new RouteChoice(),
  );
  journey.enter({ constellations: [], stars: [starInfo(1)], standingAt: 1 });
  const gate = new RevealGate();
  gate.set(phase);
  return { journey, windows: gatedJourney(journey, gate) };
}

describe('gatedJourney', () => {
  it('lets the buttons act outside the reveal', () => {
    const { journey, windows } = bench('held');
    windows.openCard(null);
    expect(journey.card.value).toBe(1);
  });

  it.each(['gather', 'parting', 'approach'] as const)('absorbs the buttons in the %s', async (phase) => {
    const { journey, windows } = bench(phase);
    windows.openCard(null);
    windows.setMode('atlas');
    expect(journey.card.value).toBeNull();
    expect(journey.mode.value).not.toBe('atlas');
    expect(await windows.flyTo(1)).toBe('refused');
  });

  it('reads the journey as it is during the reveal', () => {
    const { journey, windows } = bench('gather');
    expect(windows.standingAt.value).toBe(journey.standingAt.value);
  });
});
