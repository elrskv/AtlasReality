import { describe, expect, it } from 'vitest';
import { chainFor, chooseTier, simpleTierUrl } from './quality';

describe('chainFor', () => {
  const none = { halfFloat: false, float: false };

  it('keeps the hdr chain when the context has either colour extension', () => {
    expect(chainFor({ halfFloat: true, float: false }, { requested: null, development: false })).toBe('hdr');
    expect(chainFor({ halfFloat: false, float: true }, { requested: null, development: false })).toBe('hdr');
    expect(chainFor({ halfFloat: true, float: true }, { requested: null, development: true })).toBe('hdr');
  });

  it('falls back to rgba8 when the context has neither extension', () => {
    expect(chainFor(none, { requested: null, development: false })).toBe('rgba8');
  });

  it('forces rgba8 on ?chain=rgba8 on the development server', () => {
    expect(chainFor({ halfFloat: true, float: true }, { requested: 'rgba8', development: true })).toBe(
      'rgba8',
    );
  });

  it('forces nothing in the product build, and ignores other values', () => {
    const both = { halfFloat: true, float: true };
    expect(chainFor(both, { requested: 'rgba8', development: false })).toBe('hdr');
    expect(chainFor(both, { requested: 'hdr', development: true })).toBe('hdr');
    expect(chainFor(none, { requested: 'hdr', development: true })).toBe('rgba8');
  });
});

describe('chooseTier', () => {
  it('draws simple on a page without a secure context: the phone at the home address over http', () => {
    expect(chooseTier({ secureContext: false, requested: null })).toEqual({
      tier: 'simple',
      reason: 'insecure-page',
    });
  });

  it('draws simple when asked, on a secure page too', () => {
    expect(chooseTier({ secureContext: true, requested: 'simple' })).toEqual({
      tier: 'simple',
      reason: 'asked',
    });
  });

  it('says the page was insecure when it was both insecure and asked for', () => {
    expect(chooseTier({ secureContext: false, requested: 'simple' }).reason).toBe('insecure-page');
  });

  it('draws full on a secure page, and nothing asks for more than full', () => {
    expect(chooseTier({ secureContext: true, requested: null })).toEqual({
      tier: 'full',
      reason: 'secure-page',
    });
    expect(chooseTier({ secureContext: true, requested: 'max' }).tier).toBe('full');
    expect(chooseTier({ secureContext: true, requested: 'full' }).tier).toBe('full');
  });
});

describe('simpleTierUrl', () => {
  it('asks for the simple tier on the same page, keeping the other parameters', () => {
    expect(simpleTierUrl('')).toBe('?tier=simple');
    expect(simpleTierUrl('?dry&meter')).toBe('?dry&meter&tier=simple');
  });

  it('replaces a tier already asked for', () => {
    expect(simpleTierUrl('?tier=full&dry')).toBe('?dry&tier=simple');
  });
});
