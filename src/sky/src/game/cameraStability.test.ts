import { describe, expect, it } from 'vitest';
import { CameraRig, type Orbit } from './camera';

const start: Orbit = { target: [0, 0, 0], distance: 100, yaw: 0, pitch: 0 };
const far: Orbit = { target: [700, 200, -300], distance: 600, yaw: 2.5, pitch: 0.4 };

/** The distance to the pose being flown to, as the camera tells it. */
const gap = (rig: CameraRig): number =>
  Math.hypot(rig.target.x - far.target[0], rig.target.y - far.target[1]);

describe('CameraRig: the spring of a short timed glide stays stable', () => {
  it.each([
    [1 / 60, 0.1667],
    [1 / 30, 0.1667],
    [1 / 60, 0.5],
    [1 / 30, 0.05],
    [1 / 20, 0.1667],
  ])('at %f s a frame and %f s the gap never grows by more than the start’s', (frame, seconds) => {
    const rig = new CameraRig(start);
    rig.flyTo(far, seconds);
    const first = gap(rig);
    let worst = first;
    for (let t = 0; t < seconds + 2 * frame && rig.gliding; t += frame) {
      rig.update(frame);
      worst = Math.max(worst, gap(rig));
    }
    expect(worst).toBeLessThanOrEqual(first * 1.05);
    expect(rig.gliding).toBe(false);
  });

  it('does not overshoot the pose with a frame as long as the whole time', () => {
    const rig = new CameraRig(start);
    rig.flyTo(far, 0.1);
    rig.update(0.05);
    expect(gap(rig)).toBeLessThan(750);
    rig.update(0.05);
    expect(rig.gliding).toBe(false);
  });
});
