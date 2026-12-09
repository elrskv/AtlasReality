import { describe, expect, it } from 'vitest';
import { LINK_FAMILIES } from './model';
import { cssColour, FAMILY_COLOURS } from './palette';

describe('cssColour', () => {
  it('encodes linear values to sRGB', () => {
    expect(cssColour([0, 0, 0])).toBe('rgb(0 0 0)');
    expect(cssColour([1, 1, 1])).toBe('rgb(255 255 255)');
    expect(cssColour([0.5, 0.0, 0.001])).toBe('rgb(188 0 3)');
  });

  it('clamps what glows', () => {
    expect(cssColour([2.2, -1, 1])).toBe('rgb(255 0 255)');
  });

  it('knows every family', () => {
    for (const family of LINK_FAMILIES) expect(FAMILY_COLOURS[family]).toHaveLength(3);
  });
});
