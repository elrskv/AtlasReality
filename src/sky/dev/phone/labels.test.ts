import { PerspectiveCamera } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../src/game/vec';
import { screenPoint, wayEnd } from './labels';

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

  it('has no end when the current star is behind the eye too', () => {
    expect(wayEnd(eye(), [0, 0, 10], [5, 0, 20], 800, 600)).toBeNull();
  });
});
