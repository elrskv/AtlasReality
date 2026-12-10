import { describe, expect, it } from 'vitest';
import { CameraRig } from './camera';
import { DOLLY_RATE } from './camera';
import {
  closeUpLight,
  closeUpNearest,
  closeUpRadius,
  closeUpSize,
  constellationOrbit,
  roomAround,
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

  it('keeps the star in close-up one size while the eye comes nearer, so zooming in makes it larger', () => {
    const base = 8;
    const atStar = closeUpSize(STAR_DISTANCE, base);
    expect(atStar).toBe(closeUpRadius());
    for (let d = STAR_DISTANCE; d >= closeUpNearest(); d -= 1) expect(closeUpSize(d, base)).toBe(atStar);
  });

  it('grows the star in close-up by at most a tenth more than its neighbours per wheel tick, never shrinking (BUG-006)', () => {
    const tick = Math.exp(-DOLLY_RATE);
    for (const base of [3, 8, 11]) {
      for (let d = 3_040; d * tick >= closeUpNearest(); d *= tick) {
        const ratio = closeUpSize(d * tick, base) / closeUpSize(d, base);
        expect(ratio).toBeGreaterThanOrEqual(1 - 1e-9);
        expect(ratio).toBeLessThanOrEqual(1.1 + 1e-9);
      }
    }
  });

  it('never grows the star in close-up over its nearest neighbour', () => {
    const room = roomAround(
      [0, 0, 0],
      [
        { position: [0, 0, 30], radius: 6 },
        { position: [0, 0, 0], radius: 8 },
        { position: [100, 0, 0], radius: 11 },
      ],
    );
    expect(room).toBeCloseTo(24 * 0.8);
    expect(closeUpSize(STAR_DISTANCE, 8, 1, room)).toBeCloseTo(room);
    expect(closeUpSize(STAR_DISTANCE, 8, 1, 4)).toBe(8);
  });

  it('lights the gas from a star and a constellation, not from the whole sky', () => {
    expect(closeUpLight(STAR_DISTANCE)).toBe(1);
    expect(closeUpLight(304)).toBe(1);
    expect(closeUpLight(820)).toBe(0);
  });

  it('draws a star at its own size when the eye is far, never smaller', () => {
    expect(closeUpSize(3_040, 11)).toBe(11);
    expect(closeUpSize(3_040, 3)).toBeGreaterThanOrEqual(3);
  });

  it('stops the eye outside the star in close-up', () => {
    expect(closeUpNearest()).toBeGreaterThan(closeUpRadius());
    expect(closeUpNearest(9 / 16)).toBeGreaterThan(closeUpRadius(9 / 16));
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
