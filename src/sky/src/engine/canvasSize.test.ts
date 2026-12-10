import { describe, expect, it } from 'vitest';
import { drawnSize } from './canvasSize';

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
