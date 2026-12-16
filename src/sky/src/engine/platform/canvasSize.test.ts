import { describe, expect, it } from 'vitest';
import { drawnSize, layerReadout, layerSizes } from './canvasSize';
import { TIER_LOOK } from '../core/look';

describe('the size the sky is drawn at', () => {
  it('is the canvas size while the canvas is shown', () => {
    expect(drawnSize(1600, 900)).toEqual({ width: 1600, height: 900 });
  });

  it('is none while the window is minimised (a canvas of no size): the frame stays as it was (BUG-014)', () => {
    expect(drawnSize(0, 0)).toBeNull();
    expect(drawnSize(1600, 0)).toBeNull();
    expect(drawnSize(0, 900)).toBeNull();
  });
});

describe('the sizes of the two layers (clarification 28)', () => {
  const simple = TIER_LOOK.simple;

  it('draws the stars at the full density of a 3x phone and the gas at 1.25', () => {
    const sizes = layerSizes(390, 844, 3, simple);
    expect(sizes.front).toEqual({ ratio: 3, width: 1170, height: 2532 });
    expect(sizes.back).toEqual({ ratio: 1.25, width: 488, height: 1055 });
  });

  it('never makes the gas denser than the stars: a screen of density 1 gets one ratio for both', () => {
    const sizes = layerSizes(1280, 720, 1, simple);
    expect(sizes.front).toEqual({ ratio: 1, width: 1280, height: 720 });
    expect(sizes.back).toEqual({ ratio: 1, width: 1280, height: 720 });
  });

  it('caps the stars at the tier limit and floors the buffer as three.js does', () => {
    const sizes = layerSizes(375.5, 812, 4, simple);
    expect(sizes.front.ratio).toBe(simple.maxPixelRatio);
    expect(sizes.front.width).toBe(1126);
  });

  it('leaves the full tier with one layer at its own cap', () => {
    const sizes = layerSizes(1600, 900, 3, TIER_LOOK.full);
    expect(sizes.back).toBeNull();
    expect(sizes.front).toEqual({ ratio: 2, width: 3200, height: 1800 });
  });

  it('never makes a target of no pixels', () => {
    expect(layerSizes(0.2, 0.2, 1, simple).back).toEqual({ ratio: 1, width: 1, height: 1 });
  });

  it('names each layer for the meter panel', () => {
    expect(layerReadout(layerSizes(390, 844, 3, simple)).map((l) => l.name)).toEqual(['stars', 'gas']);
    expect(layerReadout(layerSizes(390, 844, 2, TIER_LOOK.full)).map((l) => l.name)).toEqual(['frame']);
  });
});
