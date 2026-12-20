import { describe, expect, it } from 'vitest';
import { CameraRig, MAX_DISTANCE } from './camera';
import { Framing } from './framing';
import type { Vec3 } from '../core/vec';
import { starOrbit } from './views';

const star: Vec3 = [120, 40, -300];

function settle(rig: CameraRig): void {
  for (let i = 0; i < 600; i += 1) rig.update(1 / 60);
}

describe('the view of a star when the window changes shape (BUG-014)', () => {
  it('keeps the angle the hand turned it to and changes only the distance', () => {
    const rig = new CameraRig(starOrbit(star, 16 / 9));
    rig.aspect = 16 / 9;
    const framing = new Framing(rig);
    framing.star(star);
    settle(rig);
    rig.hold(true);
    rig.rotate(200, 80);
    rig.hold(false);
    settle(rig);
    const turned = rig.orbit();

    framing.fit(0.6, star);
    settle(rig);

    const after = rig.orbit();
    expect(after.yaw).toBeCloseTo(turned.yaw, 3);
    expect(after.pitch).toBeCloseTo(turned.pitch, 3);
    expect(after.distance).toBeCloseTo(starOrbit(star, 0.6).distance, 1);
    expect(framing.atStar).toBe(true);
  });

  it('never stands the camera farther than it can, on a sliver of a window', () => {
    const rig = new CameraRig(starOrbit(star, 16 / 9));
    rig.aspect = 16 / 9;
    const framing = new Framing(rig);
    framing.star(star);
    settle(rig);
    framing.fit(0.01, star);
    expect(rig.goalDistance).toBeLessThanOrEqual(MAX_DISTANCE);
  });

  it('mid-flight, still lands on the star it was flying to', () => {
    const rig = new CameraRig(starOrbit([0, 0, -900], 16 / 9));
    rig.aspect = 16 / 9;
    const framing = new Framing(rig);
    framing.star(star);
    for (let i = 0; i < 10; i += 1) rig.update(1 / 60);
    framing.fit(0.6, star);
    settle(rig);
    const [x, y, z] = rig.orbit().target;
    const [gx, gy, gz] = starOrbit(star).target;
    expect([x - gx, y - gy, z - gz].every((d) => Math.abs(d) < 0.01)).toBe(true);
    expect(rig.distance).toBeCloseTo(starOrbit(star, 0.6).distance, 1);
  });
});
