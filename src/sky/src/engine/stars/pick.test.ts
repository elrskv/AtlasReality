import { PerspectiveCamera } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { starInfo } from '../../game/core/testing';
import { Picker, type PickTarget } from './pick';

const screen = { width: 800, height: 600 };

/** The eye at the origin looking down −z. */
function camera(fov = 50): PerspectiveCamera {
  const eye = new PerspectiveCamera(fov, screen.width / screen.height, 0.1, 1000);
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

  it('does not reach a far star through the edge of a near ball, beyond its drawn disc', () => {
    // At the rim the ball's silhouette is wider than radius / depth on the screen: the ray still enters it.
    const near = target(1, -20, 6);
    const far = target(2, -200, 2, 60.62);
    expect(new Picker().pick([near, far], camera(), screen, 595, 300)).toBe(1);
  });

  it('does not pick a ball the ray enters behind a nearer one, even with the better score', () => {
    // The ray enters the near ball at 106.4 and the far one at 112.7; the far one's nearest point is at 105.5.
    const near = target(1, -110, 13.2);
    const far = target(2, -114, 11, 24);
    expect(new Picker().pick([near, far], camera(55), screen, 468, 300)).toBe(1);
  });

  it('picks a small star drawn in front of a big ball', () => {
    const ball = target(1, -100, 20);
    const small = target(2, -30, 0.2, 0.5);
    expect(new Picker().pick([ball, small], camera(), screen, 411, 300)).toBe(2);
  });

  it('still picks a far star beside a near ball that does not cover the point', () => {
    const near = target(1, -20, 1, 6);
    const far = target(2, -200, 2);
    expect(new Picker().pick([near, far], camera(), screen, 400, 300)).toBe(2);
  });
});
