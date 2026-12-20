import { describe, expect, it } from 'vitest';
import type { Orbit } from './camera';
import { skyBatch } from './layout';
import { starInfo } from '../core/testing';
import { sub, type Vec3 } from '../core/vec';
import { constellationOrbit, FIELD_OF_VIEW_DEG, levelAt } from './views';

const HALF = Math.tan((FIELD_OF_VIEW_DEG * Math.PI) / 360);

/** Where `p` lands on a screen `aspect` wide seen from `orbit`: x and y in −1…1 when in view. */
function onScreen(orbit: Orbit, aspect: number, p: Vec3): { x: number; y: number; ahead: number } {
  const back: Vec3 = [
    Math.sin(orbit.yaw) * Math.cos(orbit.pitch),
    Math.sin(orbit.pitch),
    Math.cos(orbit.yaw) * Math.cos(orbit.pitch),
  ];
  const eye: Vec3 = [
    orbit.target[0] + back[0] * orbit.distance,
    orbit.target[1] + back[1] * orbit.distance,
    orbit.target[2] + back[2] * orbit.distance,
  ];
  const ahead: Vec3 = [-back[0], -back[1], -back[2]];
  const right = unit([-ahead[2], 0, ahead[0]]);
  const up: Vec3 = [
    right[1] * ahead[2] - right[2] * ahead[1],
    right[2] * ahead[0] - right[0] * ahead[2],
    right[0] * ahead[1] - right[1] * ahead[0],
  ];
  const rel = sub(p, eye);
  const depth = dot(rel, ahead);
  return { x: dot(rel, right) / (depth * HALF * aspect), y: dot(rel, up) / (depth * HALF), ahead: depth };
}

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: Vec3): Vec3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** A route of six steps from the most general knowledge to the most specific, laid out as the sky lays it. */
function route(): Vec3[] {
  const steps = [1, 2, 3, 4, 5, 6];
  const generality = [5_000, 40, 800, 3, 120, 1];
  const batch = skyBatch({
    constellations: [{ questionId: 7, question: 'q', steps }],
    stars: steps.map((id, i) => starInfo(id, generality[i])),
    standingAt: null,
  });
  return batch.stars.map((s) => s.position);
}

describe('the view of a constellation whose stars lie at different depths (QA, 049b593)', () => {
  for (const aspect of [852 / 393, 16 / 9, 393 / 852]) {
    it(`puts every star on the screen, ahead of the eye, at aspect ${aspect.toFixed(2)}`, () => {
      const positions = route();
      const orbit = constellationOrbit(positions, aspect);
      for (const p of positions) {
        const at = onScreen(orbit, aspect, p);
        expect(at.ahead).toBeGreaterThan(0);
        expect(Math.abs(at.x)).toBeLessThanOrEqual(1);
        expect(Math.abs(at.y)).toBeLessThanOrEqual(1);
      }
    });
  }

  it('is a view of the constellation, not of the whole sky, on a wide screen', () => {
    const orbit = constellationOrbit(route(), 16 / 9);
    expect(levelAt(orbit.distance, 16 / 9)).toBe('constellation');
  });
});
