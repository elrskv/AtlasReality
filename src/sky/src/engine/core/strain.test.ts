import { describe, expect, it } from 'vitest';
import { LoaderPose, STRAIN_CORE_END, STRAIN_CORE_START } from '../../game/card/loaderPose';
import { gasBoost, StrainPlaces, strainFlash, strainLevel } from './strain';

function pose(over: Partial<LoaderPose>): LoaderPose {
  return Object.assign(new LoaderPose(), over);
}

function zeroed(places: StrainPlaces): number[] {
  const zeros: number[] = [];
  places.finish((place) => zeros.push(place));
  return zeros;
}

describe('strainLevel', () => {
  it('is 0 without strain', () => {
    expect(strainLevel(pose({ strain: 0, strainTime: 10 }))).toBe(0);
  });

  it('starts at the start extra brightness as a share of the end one, and reaches 1 by the sixth second', () => {
    expect(strainLevel(pose({ strain: 1, strainTime: 0 }))).toBeCloseTo(STRAIN_CORE_START / STRAIN_CORE_END);
    expect(strainLevel(pose({ strain: 1, strainTime: 6 }))).toBeCloseTo(1);
    expect(strainLevel(pose({ strain: 1, strainTime: 60 }))).toBeCloseTo(1);
  });

  it('follows the strength: half the strength, half the level', () => {
    expect(strainLevel(pose({ strain: 0.5, strainTime: 6 }))).toBeCloseTo(0.5);
  });
});

describe('strainFlash', () => {
  it('holds full white through the burst, then follows the soft flash', () => {
    expect(strainFlash(pose({ burst: 0.3, flash: 0 }))).toBe(1);
    expect(strainFlash(pose({ burst: -1, flash: 0.4 }))).toBe(0.4);
  });

  it('is 0 before the answer', () => {
    expect(strainFlash(pose({}))).toBe(0);
  });
});

describe('gasBoost', () => {
  it('changes nothing for a star not written', () => {
    expect(gasBoost(0, 0)).toBe(1);
  });

  it('brightens the gas with the strain and with the flash', () => {
    expect(gasBoost(1, 0)).toBeCloseTo(1 + STRAIN_CORE_END);
    expect(gasBoost(0, 1)).toBeGreaterThan(1);
  });
});

describe('StrainPlaces', () => {
  it('zeroes nothing while every strained place is written again', () => {
    const places = new StrainPlaces();
    places.begin();
    places.mark(3);
    places.mark(5);
    expect(zeroed(places)).toEqual([]);
    places.begin();
    places.mark(5);
    places.mark(3);
    expect(zeroed(places)).toEqual([]);
  });

  it('zeroes the places written last frame and not this one', () => {
    const places = new StrainPlaces();
    places.begin();
    places.mark(3);
    places.mark(5);
    places.begin();
    places.mark(5);
    expect(zeroed(places)).toEqual([3]);
    places.begin();
    expect(zeroed(places)).toEqual([5]);
    places.begin();
    expect(zeroed(places)).toEqual([]);
  });

  it('marks a place twice as once', () => {
    const places = new StrainPlaces();
    places.begin();
    places.mark(2);
    places.mark(2);
    places.begin();
    expect(zeroed(places)).toEqual([2]);
  });

  it('forgets the places when the stars are rewritten', () => {
    const places = new StrainPlaces();
    places.begin();
    places.mark(1);
    places.clear();
    places.begin();
    expect(zeroed(places)).toEqual([]);
  });
});
