import { describe, expect, it } from 'vitest';
import { CameraRig } from './camera';
import {
  constellationOrbit,
  FIELD_OF_VIEW_DEG,
  levelAt,
  skyOrbit,
  STAR_DISTANCE,
  starOrbit,
  WAYS_REACH,
} from './views';

const degrees = (radians: number): number => (radians * 180) / Math.PI;
const halfView = Math.tan((FIELD_OF_VIEW_DEG * Math.PI) / 360);

describe('views', () => {
  it('looks at a star from the side of the centre', () => {
    const orbit = starOrbit([0, 0, 400]);
    expect(orbit.distance).toBe(STAR_DISTANCE);
    expect(new CameraRig(orbit).eye.z).toBeLessThan(400);
    expect(levelAt(orbit.distance)).toBe('star');
  });

  it('steps back from a star on a narrow screen, so the ways fit across it', () => {
    expect(starOrbit([0, 0, 400], 9 / 16).distance).toBeGreaterThan(STAR_DISTANCE);
    expect(starOrbit([0, 0, 400], 2).distance).toBe(STAR_DISTANCE);
  });

  it('sees through the 48° lens of probe 021, so stars at the sides of a wide screen stay round (BUG-002)', () => {
    const across = degrees(2 * Math.atan(halfView * (1920 / 945)));
    expect(across).toBeLessThan(85);
  });

  it('keeps the ways of a star in view on a wide screen at that lens', () => {
    expect(starOrbit([0, 0, 400], 2).distance * halfView).toBeGreaterThanOrEqual(WAYS_REACH);
  });

  it('counts a framed constellation of spread up to 260 as a constellation, wider as the whole sky', () => {
    const around = (spread: number) =>
      constellationOrbit([
        [0, 0, 300 + spread],
        [0, 0, 300 - spread],
      ]).distance;
    expect(levelAt(around(250))).toBe('constellation');
    expect(levelAt(around(270))).toBe('sky');
  });

  it('frames a constellation by its spread', () => {
    const small = constellationOrbit([
      [0, 0, 300],
      [10, 0, 300],
    ]);
    const large = constellationOrbit([
      [0, 0, 300],
      [400, 0, 300],
    ]);
    expect(small.target).toEqual([5, 0, 300]);
    expect(levelAt(small.distance)).toBe('constellation');
    expect(large.distance).toBeGreaterThan(small.distance);
  });

  it('shows the whole sky from outside', () => {
    const orbit = skyOrbit([[0, 0, 2_000]]);
    expect(orbit.target).toEqual([0, 0, 0]);
    expect(levelAt(orbit.distance)).toBe('sky');
    expect(skyOrbit([]).distance).toBeLessThan(orbit.distance);
    expect(constellationOrbit([])).toEqual(skyOrbit([]));
  });
});
