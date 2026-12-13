// The strain of a star whose card is being written, and the flash when it is ready (spec F002, clarification 12,
// 19; probe 028, variant G). The numbers of the ring's way are in `game/loaderPose.ts`; the numbers of how it looks
// are here. A star carries two numbers (`strain`, an instance attribute or two uniforms): the strain's level and
// the flash's strength; the same formulas are in the knowledge stars' materials and in the close-up's. Both tiers
// run the same nodes: nothing here needs compute shaders or float targets.

import { max, sin } from 'three/tsl';
import type { Node } from 'three/webgpu';
import {
  STRAIN_CORE_END,
  STRAIN_CORE_START,
  STRAIN_PULSE_HZ,
  STRAIN_RAYS_FLICKER,
  strainCore,
  type LoaderPose,
} from '../game/loaderPose';
import { FLASH_HALO } from './reveal';

/** The halo's glow shivers by this share of itself at full strain. */
const HALO_JITTER = 0.12;
/** The rays' and the halo's flicker: unrelated frequencies (rad/s) so that it never settles into a beat. */
const FLICKER_FAST = 23.1;
const FLICKER_SLOW = 9.1;
const JITTER_FAST = 31.7;
const JITTER_SLOW = 7.3;
const TURN = 2 * Math.PI;
/** The strain's level at which the flicker is full: the core's extra brightness at the start of the strain. */
const FLICKER_FULL = STRAIN_CORE_START / STRAIN_CORE_END;
/** The strain lights the gas by this much of its level, and the flash by this much of its strength. */
const GAS_FLASH = FLASH_HALO;

/**
 * The level written to a star: the strength of the strain (it comes up as the ring goes into the star and goes
 * out on an error) times how far the core has grown from the start's extra brightness to the end's, 0–1: at
 * level 1 the core is `STRAIN_CORE_END` brighter at the top of a pulse.
 */
export function strainLevel(pose: LoaderPose): number {
  return (pose.strain * strainCore(pose.strainTime)) / STRAIN_CORE_END;
}

/**
 * The flash written to a star: the burst holds the star at full white, then the soft flash of probe 025's B′
 * takes over from 1 (`pose.flash`). Not multiplied by «burning»: a dim star flashes and stays dim (clarification 19).
 */
export function strainFlash(pose: LoaderPose): number {
  return pose.burst >= 0 ? 1 : pose.flash;
}

/** How much brighter the gas round the star the author stands at shines while it strains or flashes (a factor ≥ 1). */
export function gasBoost(level: number, flash: number): number {
  return 1 + level * STRAIN_CORE_END + flash * GAS_FLASH;
}

/** What the star's materials multiply and add, from `level`, `flash` and the sky's clock. */
export interface Strained {
  /** The surface's brightness factor: the core pulsing at `STRAIN_PULSE_HZ`. */
  readonly core: Node<'float'>;
  /** The halo's brightness factor: the glow shivering. */
  readonly halo: Node<'float'>;
  /** The rays' brightness (and, where the shader lengthens them, length) factor: flickering by ±STRAIN_RAYS_FLICKER. */
  readonly rays: Node<'float'>;
  /** The flash for the surface, halo and rays: the larger of the reveal's flash and the writing's. */
  readonly flash: Node<'float'>;
}

/**
 * The strain of a star at sky time `time`, by `level` and `flash` (0–1 each, see `strainLevel` and
 * `strainFlash`) and the flash of its catching fire `catchFlash` (the larger of the two is drawn, so the two
 * effects at the same moment do not add up to a blinding one).
 */
export function strained(
  level: Node<'float'>,
  flash: Node<'float'>,
  time: Node<'float'>,
  catchFlash: Node<'float'>,
): Strained {
  const beat = sin(time.mul(TURN * STRAIN_PULSE_HZ))
    .mul(0.5)
    .add(0.5);
  const flicker = level.div(FLICKER_FULL).min(1);
  const wobble = (fast: number, slow: number): Node<'float'> =>
    sin(time.mul(fast).add(sin(time.mul(slow)).mul(2)));
  return {
    core: level.mul(STRAIN_CORE_END).mul(beat).add(1),
    halo: flicker.mul(HALO_JITTER).mul(wobble(JITTER_FAST, JITTER_SLOW)).add(1),
    rays: flicker.mul(STRAIN_RAYS_FLICKER).mul(wobble(FLICKER_FAST, FLICKER_SLOW)).add(1),
    flash: max(catchFlash, flash),
  };
}

/**
 * Which places (instances of the knowledge stars) were given a strain in the last frame, so that the next frame
 * can zero those it did not give one to: a writing that has ended, or been dropped, leaves no star strained.
 * Allocates nothing after the arrays have grown.
 */
export class StrainPlaces {
  private last: number[] = [];
  private now: number[] = [];

  /** A frame begins. */
  begin(): void {
    const done = this.last;
    this.last = this.now;
    this.now = done;
    this.now.length = 0;
  }

  /** The place `place` is given a strain in this frame. */
  mark(place: number): void {
    if (!this.now.includes(place)) this.now.push(place);
  }

  /** Calls `zero` for each place given a strain in the last frame and not in this one. */
  finish(zero: (place: number) => void): void {
    for (const place of this.last) {
      if (!this.now.includes(place)) zero(place);
    }
  }

  /** Forget them all: the stars were rewritten and every strain is zero (`KnowledgeStars.show`). */
  clear(): void {
    this.last.length = 0;
    this.now.length = 0;
  }
}
