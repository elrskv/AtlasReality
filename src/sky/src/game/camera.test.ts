import { describe, expect, it } from 'vitest';
import { CameraRig, MAX_DISTANCE, MIN_DISTANCE, orbitFrom, SKY_EDGE, type Orbit } from './camera';

const start: Orbit = { target: [0, 0, 0], distance: 100, yaw: 0, pitch: 0 };
const settle = (rig: CameraRig, seconds = 5): void => {
  for (let t = 0; t < seconds; t += 1 / 60) rig.update(1 / 60);
};

describe('CameraRig', () => {
  it('stands `distance` away from the point, on the side of the yaw', () => {
    const rig = new CameraRig(start);
    expect(rig.eye).toEqual({ x: 0, y: 0, z: 100 });
    expect(rig.target).toEqual({ x: 0, y: 0, z: 0 });
    expect(rig.lookingAt()).toEqual([0, 0, 0]);
  });

  it('turns around the point and never looks straight down', () => {
    const rig = new CameraRig(start);
    rig.rotate(-100, 0);
    rig.update(0);
    expect(rig.eye.x).toBeGreaterThan(0);
    rig.rotate(0, 100_000);
    rig.update(0);
    expect(Math.hypot(rig.eye.x, rig.eye.z)).toBeGreaterThan(5);
    expect(rig.distance).toBeCloseTo(100);
  });

  it('moves the point with the hand and remembers the view was moved', () => {
    const rig = new CameraRig(start);
    expect(rig.moved.value).toBe(false);
    rig.pan(-100, 0);
    rig.update(0);
    expect(rig.target.x).toBeGreaterThan(0);
    expect(rig.moved.value).toBe(true);
  });

  it('keeps the point inside the sky', () => {
    const rig = new CameraRig({ ...start, distance: MAX_DISTANCE });
    for (let i = 0; i < 100; i++) rig.pan(-1_000, 0);
    expect(Math.hypot(...rig.lookingAt())).toBeLessThanOrEqual(SKY_EDGE + 1e-6);
  });

  it('goes nearer, and at the near limit goes forward', () => {
    const rig = new CameraRig(start);
    rig.dolly(1);
    expect(rig.distance).toBeLessThan(100);
    rig.dolly(-100);
    expect(rig.distance).toBe(MAX_DISTANCE);
    const near = new CameraRig({ ...start, distance: MIN_DISTANCE });
    near.dolly(2);
    expect(near.distance).toBe(MIN_DISTANCE);
    expect(near.lookingAt()[2]).toBeLessThan(0);
  });

  it('flies to a pose on a spring and arrives', () => {
    const rig = new CameraRig(start);
    rig.pan(50, 50);
    rig.flyTo({ target: [10, 20, 30], distance: 40, yaw: 3, pitch: 0.2 });
    expect(rig.moved.value).toBe(false);
    const before = rig.lookingAt()[0];
    rig.update(1 / 60);
    expect(rig.target.x).toBeGreaterThan(before);
    expect(rig.target.x).toBeLessThan(10);
    settle(rig);
    expect(rig.lookingAt()).toEqual([10, 20, 30]);
    expect(rig.distance).toBe(40);
  });

  it('a press alone does not stop a flight; turning does', () => {
    const rig = new CameraRig(start);
    rig.flyTo({ target: [10, 0, 0], distance: 40, yaw: 0, pitch: 0 });
    expect(rig.goalDistance).toBe(40);
    rig.hold(true);
    settle(rig);
    rig.hold(false);
    expect(rig.lookingAt()).toEqual([10, 0, 0]);
    rig.flyTo({ target: [0, 0, 0], distance: 100, yaw: 0, pitch: 0 });
    rig.update(1 / 60);
    rig.rotate(10, 0);
    expect(rig.goalDistance).toBe(rig.distance);
    settle(rig);
    expect(rig.distance).toBeLessThan(100);
  });

  it('takes the shorter way round', () => {
    const rig = new CameraRig({ ...start, yaw: 3 });
    rig.flyTo({ ...start, yaw: -3 });
    rig.update(1 / 60);
    // Going from 3 to −3 the short way passes π, so the eye swings towards negative z, not through 0.
    settle(rig);
    expect(rig.eye.z).toBeLessThan(0);
  });

  it('«⌖» returns to the view the last flight set', () => {
    const rig = new CameraRig(start);
    rig.flyTo({ target: [5, 0, 0], distance: 50, yaw: 0, pitch: 0 });
    settle(rig);
    rig.pan(-300, 0);
    rig.resetView();
    settle(rig);
    expect(rig.lookingAt()).toEqual([5, 0, 0]);
    expect(rig.moved.value).toBe(false);
  });

  it('coasts after the hand lets go and then settles', () => {
    const rig = new CameraRig(start);
    rig.hold(true);
    for (let i = 0; i < 5; i++) {
      rig.rotate(-20, 0);
      rig.update(1 / 60);
    }
    rig.hold(false);
    const yawAtRelease = rig.eye.x;
    rig.update(1 / 60);
    expect(rig.eye.x).toBeGreaterThan(yawAtRelease);
    settle(rig, 3);
    const settled = rig.eye.x;
    rig.update(1 / 60);
    expect(rig.eye.x).toBeCloseTo(settled, 3);
  });

  it('does not move on a zero step', () => {
    const rig = new CameraRig(start);
    rig.update(0);
    expect(rig.eye).toEqual({ x: 0, y: 0, z: 100 });
  });
});

describe('orbitFrom', () => {
  it('looks at the target from the given side', () => {
    const rig = new CameraRig(orbitFrom([0, 0, 0], [0, 0, -2], 10));
    expect(rig.eye.z).toBeCloseTo(-10);
    const above = new CameraRig(orbitFrom([1, 1, 1], [0, 1, 0], 10));
    expect(above.eye.y).toBeGreaterThan(1);
  });

  it('copes with a zero side', () => {
    expect(orbitFrom([0, 0, 0], [0, 0, 0], 10).distance).toBe(10);
  });
});
