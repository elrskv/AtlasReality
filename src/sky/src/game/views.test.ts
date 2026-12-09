import { describe, expect, it } from 'vitest';
import { CameraRig } from './camera';
import { constellationOrbit, levelAt, skyOrbit, STAR_DISTANCE, starOrbit } from './views';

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
