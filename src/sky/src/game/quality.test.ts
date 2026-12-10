import { describe, expect, it } from 'vitest';
import { tierFor } from './quality';

describe('tierFor', () => {
  it('draws the full tier in the product build, whatever is asked', () => {
    expect(tierFor(null, true)).toBe('full');
    expect(tierFor('simple', true)).toBe('full');
  });

  it('keeps the simple tier reachable on the dev server only by asking', () => {
    expect(tierFor('simple', false)).toBe('simple');
    expect(tierFor(null, false)).toBe('full');
    expect(tierFor('max', false)).toBe('full');
  });
});
