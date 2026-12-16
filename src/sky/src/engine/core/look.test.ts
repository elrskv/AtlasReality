import { describe, expect, it } from 'vitest';
import { LINK, ROUTE_COLOUR, TIER_LOOK } from './look';
import { makeWayCrowd, makeWayGlow, NO_SLOT, setWayCrowd } from '../links/wayNodes';

describe('the link look', () => {
  it('gives the dashes to the full tier only', () => {
    expect(TIER_LOOK.full.linkDashes).toBe(true);
    expect(TIER_LOOK.simple.linkDashes).toBe(false);
  });

  it('lights the route warm: red above blue', () => {
    const [red, , blue] = ROUTE_COLOUR;
    expect(red).toBeGreaterThan(blue);
  });

  it('keeps every share between 0 and 1', () => {
    const shares = [
      LINK.wayWhite,
      LINK.hover.farShare,
      LINK.hover.shimmerDepth,
      LINK.dash.nearShare,
      LINK.dash.nearReach,
      LINK.dash.farShare,
      LINK.crowd.nearShare,
      LINK.crowd.nearReach,
      LINK.route.farShare,
    ];
    for (const share of shares) {
      expect(share).toBeGreaterThan(0);
      expect(share).toBeLessThanOrEqual(1);
    }
  });

  it('orders a dash: it rises, then falls, within one spacing step', () => {
    expect(LINK.dash.rise).toBeLessThan(LINK.dash.fallFrom);
    expect(LINK.dash.fallFrom).toBeLessThan(LINK.dash.fallTo);
    expect(LINK.dash.fallTo).toBeLessThanOrEqual(1);
  });

  it('thins the dashes where there are many ways: dimmer at the star, sparser, fainter', () => {
    expect(LINK.crowd.nearShare).toBeLessThan(LINK.dash.nearShare);
    expect(LINK.crowd.nearReach).toBeGreaterThan(LINK.dash.nearReach);
    expect(LINK.crowd.spacing).toBeGreaterThan(LINK.dash.spacing);
    expect(LINK.crowd.gain).toBeLessThan(LINK.dash.gain);
  });

  it('draws the route a little thinner than a way and never thinner than a pixel', () => {
    expect(LINK.routeHalfWidth).toBeLessThan(LINK.wayHalfWidth);
    expect(LINK.minHalfPixels).toBeGreaterThan(0);
  });
});

describe('the dashes of a star', () => {
  it('switch to the crowded numbers and back', () => {
    const crowd = makeWayCrowd();
    expect(crowd.spacing.value).toBe(LINK.dash.spacing);
    setWayCrowd(crowd, true);
    expect(crowd.spacing.value).toBe(LINK.crowd.spacing);
    expect(crowd.nearShare.value).toBe(LINK.crowd.nearShare);
    expect(crowd.nearReach.value).toBe(LINK.crowd.nearReach);
    expect(crowd.gain.value).toBe(LINK.crowd.gain);
    setWayCrowd(crowd, false);
    expect(crowd.spacing.value).toBe(LINK.dash.spacing);
    expect(crowd.gain.value).toBe(LINK.dash.gain);
  });

  it('start with no way glowing', () => {
    const glow = makeWayGlow();
    expect(glow.lighting.value).toBe(NO_SLOT);
    expect(glow.fading.value).toBe(NO_SLOT);
    expect(glow.lightingAmount.value).toBe(0);
  });
});
