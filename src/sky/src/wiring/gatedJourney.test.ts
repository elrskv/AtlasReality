import { signal } from '@preact/signals-core';
import { describe, expect, it, vi } from 'vitest';
import type { WaysShown } from '../game/sky/ways';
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

  describe('during a links show', () => {
    function shown(active: boolean) {
      const { journey } = bench('held');
      const ways = signal<WaysShown | null>({ ways: [], remaining: 0, canPage: false });
      const ended: string[] = [];
      const gate = new RevealGate();
      gate.set('held');
      const windows = gatedJourney(journey, gate, {
        ways,
        show: {
          active,
          end: (why) => {
            ended.push(why);
          },
        },
      });
      return { journey, windows, ways, ended };
    }

    it('reads the ways of the focus, not the journey', () => {
      const { windows, ways, journey } = shown(true);
      expect(windows.ways).toBe(ways);
      expect(windows.ways).not.toBe(journey.ways);
    });

    it('ends the show on «Назад» and does not step back', async () => {
      const { windows, ended, journey } = shown(true);
      const back = vi.spyOn(journey, 'back');
      await windows.back();
      expect(ended).toEqual(['escape']);
      expect(back).not.toHaveBeenCalled();
    });

    it('steps back when no show is on', async () => {
      const { windows, ended, journey } = shown(false);
      const back = vi.spyOn(journey, 'back');
      await windows.back();
      expect(ended).toEqual([]);
      expect(back).toHaveBeenCalled();
    });

    it('does not page the ways while a show is on', () => {
      const { windows, journey } = shown(true);
      const more = vi.spyOn(journey, 'moreWays');
      windows.moreWays();
      expect(more).not.toHaveBeenCalled();
    });

    it('pages the ways when no show is on', () => {
      const { windows, journey } = shown(false);
      const more = vi.spyOn(journey, 'moreWays');
      windows.moreWays();
      expect(more).toHaveBeenCalled();
    });

    it('does not end the show in the reveal: the button does nothing there', async () => {
      const { journey } = bench('gather');
      const gate = new RevealGate();
      gate.set('gather');
      const ended: string[] = [];
      const windows = gatedJourney(journey, gate, {
        ways: journey.ways,
        show: { active: true, end: (why) => void ended.push(why) },
      });
      await windows.back();
      expect(ended).toEqual([]);
    });
  });

  it('reads the journey as it is during the reveal', () => {
    const { journey, windows } = bench('gather');
    expect(windows.standingAt.value).toBe(journey.standingAt.value);
  });
});
