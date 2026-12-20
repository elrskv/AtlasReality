import { describe, expect, it } from 'vitest';
import { CameraRig, MAX_DISTANCE, MIN_DISTANCE, orbitFrom, SKY_EDGE, type Orbit } from './camera';
import { Gestures, type PointerSample } from '../input/input';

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

describe('CameraRig near the star in close-up', () => {
  const star: [number, number, number] = [0, 0, 0];
  const eyeOff = (rig: CameraRig): number => Math.hypot(rig.eye.x, rig.eye.y, rig.eye.z);

  it('stops a zoom at the nearest the eye may come, and the point stays on the star', () => {
    const rig = new CameraRig({ ...start, distance: 222 });
    rig.avoid(star, 48);
    for (let i = 0; i < 200; i++) rig.dolly(3);
    rig.update(1 / 60);
    expect(eyeOff(rig)).toBeCloseTo(48, 6);
    expect(rig.lookingAt()).toEqual([0, 0, 0]);
  });

  it('does not let a zoom carry the eye into the star when the point was moved off it', () => {
    const rig = new CameraRig({ target: [0, 0, 60], distance: 100, yaw: 0, pitch: 0 });
    rig.avoid(star, 48);
    for (let i = 0; i < 400; i++) {
      rig.dolly(3);
      rig.update(1 / 60);
      expect(eyeOff(rig)).toBeGreaterThanOrEqual(48 - 1e-6);
    }
    expect(eyeOff(rig)).toBeCloseTo(48, 6);
  });

  it('turns freely around the star once a zoom has stopped at it', () => {
    // Not round numbers: the zoom stops the eye on the sphere within rounding.
    const at: [number, number, number] = [13.7, -7.3, 401.9];
    const rig = new CameraRig({ target: at, distance: 222, yaw: 0.73, pitch: 0.31 });
    rig.avoid(at, 48.3);
    for (let i = 0; i < 200; i++) rig.dolly(3);
    rig.update(1 / 60);
    const yaw = rig.orbit().yaw;
    rig.hold(true);
    for (let i = 0; i < 10; i++) rig.rotate(10, 0);
    expect(rig.orbit().yaw).toBeCloseTo(yaw - 10 * 10 * 0.0066, 6);
    rig.hold(false);
    const turned = rig.orbit().yaw;
    // The self-turn starts after QUIET_SECONDS without a touch.
    for (let i = 0; i < 25 * 60; i++) rig.update(1 / 60);
    expect(rig.orbit().yaw).not.toBeCloseTo(turned, 3);
  });

  it('zooms freely past the star when its line of sight misses it', () => {
    const rig = new CameraRig({ target: [50, 0, 0], distance: 80, yaw: 0, pitch: 0 });
    rig.avoid(star, 48);
    rig.dolly(1);
    expect(rig.distance).toBeLessThan(80);
    rig.dolly(-2);
    expect(rig.distance).toBeGreaterThan(80);
  });

  it('does not let turning, or coasting after it, sweep the eye into the star', () => {
    const rig = new CameraRig({ target: [50, 0, 0], distance: 60, yaw: 0, pitch: 0 });
    rig.avoid(star, 48);
    rig.hold(true);
    for (let i = 0; i < 100; i++) {
      rig.rotate(10, 0);
      rig.update(1 / 60);
      expect(eyeOff(rig)).toBeGreaterThanOrEqual(48 - 1e-6);
    }
    rig.hold(false);
    for (let i = 0; i < 300; i++) {
      rig.update(1 / 60);
      expect(eyeOff(rig)).toBeGreaterThanOrEqual(48 - 1e-6);
    }
  });

  it('a pinch whose fingers move in turn does not carry the star off the screen (BUG-005)', () => {
    const rig = new CameraRig({ ...start, distance: 222 });
    rig.avoid(star, 48);
    const ignore = (): void => undefined;
    const gestures = new Gestures({
      hold: (held) => {
        rig.hold(held);
      },
      rotate: (dx, dy) => {
        rig.rotate(dx, dy);
      },
      pan: (dx, dy) => {
        rig.pan(dx, dy);
      },
      dolly: (amount) => {
        rig.dolly(amount);
      },
      tap: ignore,
      hover: ignore,
      unhover: ignore,
      openCard: ignore,
      mark: ignore,
      doubleTap: () => false,
      back: ignore,
    });
    const finger = (id: number, x: number, time: number): PointerSample => ({
      id,
      kind: 'touch',
      x,
      y: 400,
      time,
      buttons: 1,
      button: 0,
    });
    let time = 0;
    for (let pinch = 0; pinch < 8; pinch++) {
      // Two fingers 80 px apart spread to 300 px around the middle of a phone's screen, the browser telling
      // one finger's step after the other's, a frame for each.
      gestures.down(finger(1, 148, time));
      gestures.down(finger(2, 228, time));
      const frame = (id: number, x: number): void => {
        time += 1000 / 60;
        gestures.move(finger(id, x, time));
        gestures.tick(time);
        rig.update(1 / 60);
      };
      for (let step = 1; step <= 10; step++) {
        frame(1, 148 - 11 * step);
        frame(2, 228 + 11 * step);
      }
      gestures.up(finger(1, 38, time));
      gestures.up(finger(2, 338, time));
      settle(rig, 1);
      time += 1000;
    }
    const { x, y, z } = rig.eye;
    const [tx, ty, tz] = rig.lookingAt();
    // The star stays within 5° of where the eye looks.
    const cos =
      ((tx - x) * -x + (ty - y) * -y + (tz - z) * -z) /
      (Math.hypot(tx - x, ty - y, tz - z) * Math.hypot(x, y, z));
    expect(cos).toBeGreaterThan(Math.cos((5 * Math.PI) / 180));
  });

  it('zooms down to the usual near limit with no star to avoid', () => {
    const rig = new CameraRig({ ...start, distance: 222 });
    rig.avoid(null, 48);
    for (let i = 0; i < 200; i++) rig.dolly(3);
    expect(rig.distance).toBe(MIN_DISTANCE);
  });
});
