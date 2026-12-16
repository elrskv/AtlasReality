// Shader nodes of the ways of the current star and of the trail (F001 1.3, clarification 26): the filament
// that lights under the cursor, the dashes that run from the star, the dimming of those dashes near the star
// when there are many ways, and the still ribbon of the simple tier and the trail. Glow and crowd are
// uniforms, so a new star with three ways or fifty never rebuilds a material (frontend standard, section 3).
// Every number comes from `LINK`.

import { exp, float, fract, mix, sin, smoothstep, uniform, vec3, vec4 } from 'three/tsl';
import type { Node, UniformNode } from 'three/webgpu';
import { LINK } from '../core/look';
import { crossProfile, distanceShare, ribbonShape, type RibbonShape } from './ribbonNodes';

type Float = Node<'float'>;
type FloatUniform = UniformNode<'float'>;
const WHITE = vec3(1, 1, 1);

/** Slot value that no way has: nothing glows. */
export const NO_SLOT = -1;

/** The way that lights and the one that goes out: slots of the ribbons and how lit each is (0–1). */
export interface WayGlow {
  readonly lighting: FloatUniform;
  readonly lightingAmount: FloatUniform;
  readonly fading: FloatUniform;
  readonly fadingAmount: FloatUniform;
}

export function makeWayGlow(): WayGlow {
  return {
    lighting: uniform(NO_SLOT),
    lightingAmount: uniform(0),
    fading: uniform(NO_SLOT),
    fadingAmount: uniform(0),
  };
}

/** What changes with the number of ways at the star: how the dashes thin out near it. */
export interface WayCrowd {
  /** Share of light at the star. */
  readonly nearShare: FloatUniform;
  /** Share of the way, 0–1, where the light is full. */
  readonly nearReach: FloatUniform;
  /** World units between dashes. */
  readonly spacing: FloatUniform;
  /** How bright the dashes are at their best. */
  readonly gain: FloatUniform;
}

export function makeWayCrowd(): WayCrowd {
  return {
    nearShare: uniform(LINK.dash.nearShare),
    nearReach: uniform(LINK.dash.nearReach),
    spacing: uniform(LINK.dash.spacing),
    gain: uniform(LINK.dash.gain),
  };
}

/** Sets the dashes for a star with few ways, or for one with many (`LINK.crowd`): the star's dashes go out at the centre. */
export function setWayCrowd(crowd: WayCrowd, many: boolean): void {
  const look = many ? LINK.crowd : LINK.dash;
  crowd.nearShare.value = look.nearShare;
  crowd.nearReach.value = look.nearReach;
  crowd.spacing.value = look.spacing;
  crowd.gain.value = look.gain;
}

/** The turn of the ways (spec F002): how visible they are and how much of each one's length is drawn. */
export interface WayTurn {
  readonly alpha: FloatUniform;
  /** Share of the length drawn, 0 to `1 + WAY_GROW_EDGE`: the front of a growing way is soft, and gone at the top. */
  readonly reach: FloatUniform;
}

/** The softness of the front of a growing way, as a share of its length. */
export const WAY_GROW_EDGE = 0.1;

export function makeWayTurn(): WayTurn {
  return { alpha: uniform(1), reach: uniform(1 + WAY_GROW_EDGE) };
}

/** How much of the way shows at a point `along` it: the turn's fade, and the front of its growth; the trail is not turned. */
function turned(s: RibbonShape, turn: WayTurn): Float {
  const front = float(1).sub(smoothstep(turn.reach.sub(WAY_GROW_EDGE), turn.reach, s.along));
  return mix(turn.alpha.mul(front), float(1), s.still);
}

/** How lit the ribbon of slot `slot` is by the cursor, 0–1: the lighting way and the fading one add up. */
function glowAmount(slot: Float, glow: WayGlow): Float {
  const near = (target: FloatUniform, amount: FloatUniform): Float =>
    slot
      .sub(target)
      .abs()
      .lessThan(LINK.slotTolerance)
      .and(slot.greaterThan(-LINK.slotTolerance))
      .select(amount, float(0));
  return near(glow.lighting, glow.lightingAmount).add(near(glow.fading, glow.fadingAmount));
}

/**
 * Draws: the filament of a way under the cursor at full light: a soft glow with a bright core, shimmering a
 * little, brightest at the current star and down to a quarter at the neighbour.
 */
function filament(s: RibbonShape, time: FloatUniform): Float {
  const H = LINK.hover;
  const wave = time.mul(H.shimmerSpeed).add(s.flow.mul(H.shimmerAlong)).add(s.phase.mul(H.shimmerPhase));
  const shimmer = sin(wave).mul(H.shimmerDepth).add(1);
  const body = exp(s.side.mul(s.side).mul(-H.glowFalloff)).mul(H.glow);
  const core = crossProfile(s.side, H.coreFalloff).mul(H.core);
  const along = mix(float(1), float(H.farShare), s.along);
  return body.add(core).mul(along).mul(shimmer).mul(H.gain);
}

/**
 * Draws: dashes that run from the star to the neighbour. They fade to the far end, are dimmer near the star
 * by `crowd` (almost out and sparser where there are many ways), and keep one length at any spacing.
 */
function dashes(s: RibbonShape, time: FloatUniform, crowd: WayCrowd): Float {
  const D = LINK.dash;
  const run = s.flow
    .sub(time.mul(D.speed * D.spacing))
    .div(crowd.spacing)
    .add(s.phase);
  const p = fract(run);
  const k = crowd.spacing.reciprocal().mul(D.spacing);
  const dash = smoothstep(0, k.mul(D.rise), p).mul(
    float(1).sub(smoothstep(k.mul(D.fallFrom), k.mul(D.fallTo), p)),
  );
  const near = mix(crowd.nearShare, float(1), smoothstep(0, crowd.nearReach, s.along));
  const fade = mix(float(1), float(D.farShare), s.along);
  return crossProfile(s.side, D.falloff).mul(dash).mul(fade).mul(crowd.gain).mul(near);
}

/** Draws: a faint ribbon that does not move, brighter at the first end and fading to the far one. */
function still(s: RibbonShape): Float {
  const fade = mix(float(1), float(LINK.dash.farShare), s.along);
  return crossProfile(s.side, LINK.still.falloff).mul(fade).mul(LINK.still.gain);
}

/**
 * Draws: the ways of the current star and the trail. Under the cursor a way is the hover filament, in the
 * colour of the neighbour whitened at its core. Otherwise, with `dashes` on, a way is a line of dashes
 * running from the star; with them off (the simple tier), and always for the trail, a faint still ribbon
 * with no dimming near the star. Fades with distance, and with the turn of the ways (not the trail's).
 */
export function wayLook(
  time: FloatUniform,
  glow: WayGlow,
  crowd: WayCrowd,
  withDashes: boolean,
  turn: WayTurn,
): Node<'vec4'> {
  const s = ribbonShape();
  const lit = glowAmount(s.slot, glow).mul(filament(s, time));
  const core = crossProfile(s.side, LINK.hover.coreFalloff);
  const lightColour = mix(s.hue, WHITE, core.mul(LINK.hover.coreWhite)).mul(lit);
  const quiet = still(s);
  const moving = withDashes ? mix(dashes(s, time, crowd), quiet, s.still) : quiet;
  const hushed = float(1).sub(glowAmount(s.slot, glow));
  // Dashes are whitened; a still ribbon (the simple tier, the trail) keeps the star's hue in both tiers.
  const resting = withDashes ? mix(mix(s.hue, WHITE, LINK.dash.white), s.hue, s.still) : s.hue;
  return vec4(lightColour.add(resting.mul(moving).mul(hushed)).mul(distanceShare()).mul(turned(s, turn)), 1);
}
