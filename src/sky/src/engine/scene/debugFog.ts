// The answer's fog, to be looked at before the director exists (F001 1.4, task T74): with `?debug` the page gets
// `atlasFogDemo(mode)`. `'wait'` stands the fog round the eye; `'route'` flows it to the first stars of the
// sky, parts it along them slowly (the debug pace of 20 s) and lets those stars and the threads between them
// come out as it passes; `'off'` disperses it. It uses the game's own `AnswerFog` and `revealTimeline`, and
// changes nothing without the flag. `atlasFog()` is the director's reading of the real fog (T77).

import { AnswerFog, paceFor } from '../../game/reveal/answerFog';
import type { FogReading } from '../../game/reveal/fogReading';
import { frontAt, revealTimeline } from '../../game/reveal/revealTimeline';
import type { Vec3 } from '../../game/core/vec';
import { THREAD_EMERGE_SECONDS } from '../core/emergence';
import type { SkyReveal } from '../reveal/skyReveal';
import type { World } from './skyScene';

/** How many stars of the sky the demo route runs through. */
const ROUTE_STARS = 6;

export type FogDemoMode = 'wait' | 'route' | 'off';

/**
 * Puts `atlasFog()` on the page with `?debug`: the state of the answer's fog and reveal in numbers
 * (`game/fogReading.ts`). Returns the function it put there, or null without the flag.
 */
export function exposeAtlasFog(
  read: () => FogReading,
  search: string,
  page: object = window,
): (() => FogReading) | null {
  if (!new URLSearchParams(search).has('debug')) return null;
  Object.defineProperty(page, 'atlasFog', { value: read, configurable: true });
  return read;
}

/** Puts `atlasFogDemo` on the page with `?debug`; returns the function it put there, or null. */
export function exposeFogDemo(
  reveal: SkyReveal,
  world: () => World | null,
  search: string,
  page: object = window,
): ((mode: FogDemoMode) => string) | null {
  if (!new URLSearchParams(search).has('debug')) return null;
  const fog = new AnswerFog();
  let clock = 0;
  let timeline = revealTimeline(0);
  const run = (mode: FogDemoMode): string => {
    const now = world();
    if (now === null) return 'no sky yet';
    if (mode === 'off') {
      fog.disperse();
      reveal.clear();
      return 'dispersing';
    }
    reveal.showFog(fog);
    reveal.drive((seconds) => {
      fog.advance(seconds);
      clock += seconds;
      fog.part(frontAt(timeline, clock));
    });
    if (mode === 'wait') {
      fog.standAt([now.eye.x, now.eye.y, now.eye.z]);
      return 'waiting';
    }
    return route(fog, reveal, now, (made) => {
      timeline = made;
      clock = 0;
    });
  };
  Object.defineProperty(page, 'atlasFogDemo', { value: run, configurable: true });
  return run;
}

/** Flow the fog to the first stars of the sky and lay the moments they and their threads come out at. */
function route(
  fog: AnswerFog,
  reveal: SkyReveal,
  world: World,
  started: (timeline: ReturnType<typeof revealTimeline>) => void,
): string {
  const stars = world.stars.all().slice(0, ROUTE_STARS);
  const positions: Vec3[] = stars.map((star) => star.position);
  const timeline = revealTimeline(stars.length, { slow: true });
  started(timeline);
  fog.flowTo(positions, paceFor(timeline.gatherSeconds, timeline.stepSeconds));
  const at = (step: number): number => timeline.gatherSeconds + step * timeline.stepSeconds;
  reveal.schedule({
    stars: stars.map((star, step) => ({ id: star.id, after: at(step) })),
    threads: stars.slice(1).map((star, step) => ({
      from: stars[step]?.id ?? star.id,
      to: star.id,
      after: at(step + 1) - THREAD_EMERGE_SECONDS,
    })),
  });
  return `revealing ${String(stars.length)} stars`;
}
