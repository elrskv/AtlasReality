import { PerspectiveCamera } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { starInfo } from '../game/testing';
import { Picker, type PickTarget } from './pick';

const screen = { width: 800, height: 600 };

/** The eye at the origin looking down −z. */
function camera(): PerspectiveCamera {
  const eye = new PerspectiveCamera(50, screen.width / screen.height, 0.1, 1000);
  eye.updateMatrixWorld();
  return eye;
}

const target = (id: number, z: number, radius: number, x = 0): PickTarget => ({
  star: { ...starInfo(id), position: [x, 0, z] },
  radius,
});

describe('Picker', () => {
  it('picks the star whose drawn disc is under the point', () => {
    expect(new Picker().pick([target(1, -50, 2)], camera(), screen, 400, 300)).toBe(1);
  });

  it('picks nothing far from every star', () => {
    expect(new Picker().pick([target(1, -50, 2)], camera(), screen, 10, 10)).toBeNull();
  });

  it('skips a star behind the eye', () => {
    expect(new Picker().pick([target(1, 50, 2)], camera(), screen, 400, 300)).toBeNull();
  });

  it('does not reach a far star through the near ball that covers it', () => {
    // The far star's centre sits under the point; the near ball's disc covers the point off its centre.
    const near = target(1, -20, 6, 3);
    const far = target(2, -200, 2);
    expect(new Picker().pick([near, far], camera(), screen, 400, 300)).toBe(1);
  });

  it('still picks a far star beside a near ball that does not cover the point', () => {
    const near = target(1, -20, 1, 6);
    const far = target(2, -200, 2);
    expect(new Picker().pick([near, far], camera(), screen, 400, 300)).toBe(2);
  });
});
