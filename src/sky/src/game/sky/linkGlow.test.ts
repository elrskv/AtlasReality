import { describe, expect, it } from 'vitest';
import { LinkGlow } from './linkGlow';

const near = (value: number, expected: number): void => {
  expect(value).toBeCloseTo(expected, 6);
};

describe('LinkGlow', () => {
  it('starts dark', () => {
    const glow = new LinkGlow();
    expect(glow.litId).toBe(-1);
    expect(glow.fadingId).toBe(-1);
    near(glow.litK, 0);
    near(glow.fadingK, 0);
  });

  it('comes up from 0 to 1 in a quarter of a second and stops there', () => {
    const glow = new LinkGlow();
    glow.aim(7);
    glow.advance(0.125);
    expect(glow.litId).toBe(7);
    near(glow.litK, 0.5);
    glow.advance(0.125);
    near(glow.litK, 1);
    glow.advance(1);
    near(glow.litK, 1);
  });

  it('goes out from 1 to 0 in a quarter of a second when the cursor leaves', () => {
    const glow = new LinkGlow();
    glow.aim(7);
    glow.advance(1);
    glow.aim(null);
    expect(glow.litId).toBe(-1);
    expect(glow.fadingId).toBe(7);
    near(glow.fadingK, 1);
    glow.advance(0.125);
    near(glow.fadingK, 0.5);
    glow.advance(0.125);
    expect(glow.fadingId).toBe(-1);
    near(glow.fadingK, 0);
  });

  it('keeps the share of light of both ways when the target changes halfway', () => {
    const glow = new LinkGlow();
    glow.aim(1);
    glow.advance(0.125);
    glow.aim(2);
    expect(glow.fadingId).toBe(1);
    near(glow.fadingK, 0.5);
    expect(glow.litId).toBe(2);
    near(glow.litK, 0);
    glow.advance(0.0625);
    near(glow.fadingK, 0.25);
    near(glow.litK, 0.25);
  });

  it('on a third target keeps the brighter of the two fading, so no bright way goes out at once', () => {
    const glow = new LinkGlow();
    glow.aim(1);
    glow.advance(0.25);
    glow.aim(2);
    glow.advance(0.025);
    glow.aim(3);
    expect(glow.fadingId).toBe(1);
    near(glow.fadingK, 0.9);
  });

  it('continues a fading way from its own share when the cursor returns to it', () => {
    const glow = new LinkGlow();
    glow.aim(1);
    glow.advance(1);
    glow.aim(2);
    glow.advance(0.0625);
    glow.aim(1);
    expect(glow.litId).toBe(1);
    near(glow.litK, 0.75);
    expect(glow.fadingId).toBe(2);
    near(glow.fadingK, 0.25);
  });

  it('ignores aiming at the way that is already lit', () => {
    const glow = new LinkGlow();
    glow.aim(3);
    glow.advance(0.0625);
    glow.aim(3);
    near(glow.litK, 0.25);
    expect(glow.fadingId).toBe(-1);
  });

  it('lets a fading way finish when the cursor stays idle', () => {
    const glow = new LinkGlow();
    glow.aim(3);
    glow.advance(1);
    glow.aim(null);
    glow.aim(null);
    near(glow.fadingK, 1);
    expect(glow.fadingId).toBe(3);
  });

  it('puts out at once a way that is no longer in the set', () => {
    const glow = new LinkGlow();
    glow.aim(1);
    glow.advance(1);
    glow.aim(2);
    glow.advance(0.0625);
    glow.keepOnly((id) => id === 1);
    expect(glow.litId).toBe(-1);
    near(glow.litK, 0);
    expect(glow.fadingId).toBe(1);
    glow.keepOnly(() => false);
    expect(glow.fadingId).toBe(-1);
    near(glow.fadingK, 0);
  });

  it('keeps the share of ways that stay in the set', () => {
    const glow = new LinkGlow();
    glow.aim(1);
    glow.advance(0.125);
    glow.keepOnly(() => true);
    expect(glow.litId).toBe(1);
    near(glow.litK, 0.5);
  });

  it('does not allocate in advance: the state is numeric fields only', () => {
    const glow = new LinkGlow();
    glow.aim(1);
    glow.aim(2);
    const before = Object.keys(glow).sort();
    for (let i = 0; i < 1000; i++) glow.advance(0.016);
    expect(Object.keys(glow).sort()).toEqual(before);
    for (const value of Object.values(glow)) expect(typeof value).toBe('number');
  });
});
