import { PerspectiveCamera } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../src/game/vec';
import { hotWayPoint, labelPlace, lastInside, screenPoint, wayEnd } from './labels';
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
    expect(point?.x).toBeLessThanOrEqual(800);
    expect(point?.y).toBeGreaterThanOrEqual(0);
    expect(point?.y).toBeLessThanOrEqual(600);
  });

  it('names a way that lies wholly near the right edge, with the current star off-centre', () => {
    const at = starOf(CURRENT)?.position ?? [0, 0, 0];
    const camera = new PerspectiveCamera(60, 390 / 844, 0.5, 10_000);
    // The eye looks past the current star, so it stands to the right of the screen's middle.
    camera.position.set(at[0] - 40, at[1], at[2] + 200);
    camera.lookAt(at[0] - 40, at[1], at[2]);
    camera.updateMatrixWorld();
    const near: Vec3 = [at[0] + 5, at[1] + 10, at[2]];
    const star = screenPoint(camera, near, 390, 844);
    expect(star?.x).toBeGreaterThan(250);
    expect(star?.x).toBeLessThan(390);
    expect(hotWayPoint(camera, near, 390, 844)).toEqual(star);
  });

  it('moves a long flipped name below the current star name it would cover', () => {
    // Stars on one line: the current one at (148, 360), its name 160..300; the chosen one at (319, 360).
    const current = { x0: 160, y0: 352, x1: 300, y1: 372 };
    const size = { width: 230, height: 20 };
    const at = labelPlace({ x: 319, y: 360 }, size, { width: 390, height: 844 }, current);
    expect(at).toEqual({ x: 77, y: 374 });
    const top = labelPlace(
      { x: 319, y: 830 },
      size,
      { width: 390, height: 844 },
      { ...current, y0: 816, y1: 836 },
    );
    expect(top.y).toBe(816 - 2 - 20);
  });

  it('puts a long name left of its point at the right edge, inside the screen', () => {
    const size = { width: 230, height: 20 };
    expect(labelPlace({ x: 300, y: 400 }, size, { width: 390, height: 844 })).toEqual({ x: 58, y: 392 });
    expect(labelPlace({ x: 100, y: 400 }, size, { width: 390, height: 844 })).toEqual({ x: 112, y: 392 });
    expect(labelPlace({ x: 380, y: 2 }, { width: 400, height: 20 }, { width: 390, height: 844 })).toEqual({
      x: 0,
      y: 0,
    });
  });

  it('finds where a diagonal way leaves the screen, on the way itself', () => {
    const box = { x0: 0, y0: 0, x1: 800, y1: 600 };
    // From (300, 300) up and to the right, out through the top edge at x = 300 + 300·(200/600).
    const point = lastInside({ x: 300, y: 300 }, { x: 500, y: -300 }, box);
    expect(point?.y).toBeCloseTo(0);
    expect(point?.x).toBeCloseTo(300 + (300 * 200) / 600);
    expect(lastInside({ x: 300, y: 300 }, { x: 400, y: 350 }, box)).toEqual({ x: 400, y: 350 });
    expect(lastInside({ x: -50, y: 700 }, { x: -10, y: 900 }, box)).toBeNull();
  });

  it('names a chosen way whose star is in front of the eye but off the screen, next to its line', () => {
    const at = starOf(CURRENT)?.position ?? [0, 0, 0];
    const camera = new PerspectiveCamera(60, 800 / 600, 0.5, 10_000);
    camera.position.set(at[0], at[1], at[2] + 40);
    camera.lookAt(at[0], at[1], at[2]);
    camera.updateMatrixWorld();
    const aside: Vec3 = [at[0] + 300, at[1] + 100, at[2] - 20];
    const star = screenPoint(camera, aside, 800, 600);
    expect(star?.x).toBeGreaterThan(800);
    const point = hotWayPoint(camera, aside, 800, 600);
    const origin = screenPoint(camera, at, 800, 600);
    expect(point?.x).toBeCloseTo(800);
    // On the line from the current star towards the star: the same slope.
    const slope = ((star?.y ?? 0) - (origin?.y ?? 0)) / ((star?.x ?? 1) - (origin?.x ?? 0));
    expect(((point?.y ?? 0) - (origin?.y ?? 0)) / ((point?.x ?? 1) - (origin?.x ?? 0))).toBeCloseTo(slope);
  });

  it('has no end when the current star is behind the eye too', () => {
    expect(wayEnd(eye(), [0, 0, 10], [5, 0, 20], 800, 600)).toBeNull();
  });
});
