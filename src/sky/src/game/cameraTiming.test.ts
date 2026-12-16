import { describe, expect, it } from 'vitest';
import { CameraRig, type Orbit } from './camera';

const start: Orbit = { target: [0, 0, 0], distance: 100, yaw: 0, pitch: 0 };
const far: Orbit = { target: [700, 200, -300], distance: 600, yaw: 2.5, pitch: 0.4 };
const FRAME = 1 / 60;

const run = (rig: CameraRig, seconds: number): void => {
  for (let t = 0; t < seconds - 1e-9; t += FRAME) rig.update(FRAME);
};

describe('CameraRig: a glide with its own time', () => {
  it('is at the pose when the time is up, though the pose is far', () => {
    for (const seconds of [1, 0.5, 0.1667, 4]) {
      const rig = new CameraRig(start);
      rig.flyTo(far, seconds);
      run(rig, seconds - 3 * FRAME);
      expect(rig.gliding).toBe(true);
      run(rig, 6 * FRAME);
      expect(rig.gliding).toBe(false);
      expect(rig.target.x).toBeCloseTo(700, 5);
      expect(rig.distance).toBeCloseTo(600, 5);
    }
  });

  it('is well on its way at half of its time', () => {
    const rig = new CameraRig(start);
    rig.flyTo(far, 1);
    run(rig, 0.5);
    expect(rig.target.x).toBeGreaterThan(300);
    expect(rig.target.x).toBeLessThan(700);
  });

  it('leaves the usual glide as it was: it is not over in a second', () => {
    const rig = new CameraRig(start);
    rig.flyTo(far);
    run(rig, 1.1);
    expect(rig.gliding).toBe(true);
    run(rig, 5);
    expect(rig.gliding).toBe(false);
  });

  it('forgets the time with the next glide: a usual one follows a timed one', () => {
    const rig = new CameraRig(start);
    rig.flyTo(far, 0.2);
    run(rig, 0.3);
    rig.flyTo(start);
    run(rig, 1.1);
    expect(rig.gliding).toBe(true);
  });

  it('is stopped by a hand, and does not jump to the pose when its time is up', () => {
    const rig = new CameraRig(start);
    rig.flyTo(far, 1);
    run(rig, 0.3);
    rig.rotate(10, 0);
    expect(rig.gliding).toBe(false);
    run(rig, 2);
    expect(rig.target.x).toBeLessThan(699);
  });
});
