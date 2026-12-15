import { PerspectiveCamera } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../src/game/vec';
import { hotWayPoint, screenPoint, wayEnd } from './labels';
import { CURRENT, starOf } from './scene';

/** An eye at the origin looking down −z, on an 800 by 600 screen. */
function eye(): PerspectiveCamera {
  const camera = new PerspectiveCamera(60, 800 / 600, 0.5, 10_000);
  camera.position.set(0, 0, 0);
  camera.lookAt(0, 0, -1);
  camera.updateMatrixWorld();
  return camera;
}

describe('probe 029: where a way ends on screen for a tap (GPT check, 16.12)', () => {
  it('ends at its star when the star is in front of the eye', () => {
    const camera = eye();
    const to: Vec3 = [20, 0, -100];
    expect(wayEnd(camera, [0, 0, -50], to, 800, 600)).toEqual(screenPoint(camera, to, 800, 600));
  });

  it('is cut in front of the eye when its star is behind it, so the visible way can be tapped', () => {
    const camera = eye();
    const from: Vec3 = [0, 0, -50];
    const to: Vec3 = [15, 60, 5];
    expect(screenPoint(camera, to, 800, 600)).toBeNull();
    const end = wayEnd(camera, from, to, 800, 600);
    expect(end).not.toBeNull();
    // Up and to the right of the current star, as the way runs.
    const start = screenPoint(camera, from, 800, 600);
    expect(end?.x).toBeGreaterThan(start?.x ?? Infinity);
    expect(end?.y).toBeLessThan(start?.y ?? -Infinity);
  });

  it('is cut at the near plane, where the drawn way stops, not short of it', () => {
    // A way nearly along the view: the drawn line reaches x ≈ 694 at the near plane (GPT check, 16.12).
    const end = wayEnd(eye(), [0, 0, -90], [0.3, 0, 5], 800, 600);
    expect(end?.x).toBeGreaterThan(680);
  });

  it('names the chosen way on the screen when its star is behind the eye', () => {
    const at = starOf(CURRENT)?.position ?? [0, 0, 0];
    const camera = new PerspectiveCamera(60, 800 / 600, 0.5, 10_000);
    camera.position.set(at[0], at[1], at[2] + 40);
    camera.lookAt(at[0], at[1], at[2]);
    camera.updateMatrixWorld();
    const behind: Vec3 = [at[0] + 10, at[1] + 10, at[2] + 60];
    expect(screenPoint(camera, behind, 800, 600)).toBeNull();
    const point = hotWayPoint(camera, behind, 800, 600);
    expect(point?.x).toBeGreaterThanOrEqual(0);
    expect(point?.x).toBeLessThanOrEqual(800 - 140);
    expect(point?.y).toBeGreaterThanOrEqual(20);
    expect(point?.y).toBeLessThanOrEqual(600 - 20);
  });

  it('has no end when the current star is behind the eye too', () => {
    expect(wayEnd(eye(), [0, 0, 10], [5, 0, 20], 800, 600)).toBeNull();
  });
});
