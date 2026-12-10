// Threads between stars: the routes of questions and the ways of a star in the colour of their family
// (game design, section 6). Thin quiet lines, added to the light, fainter the farther they are from the eye. The game keeps them in batches with the stars;
// here they are one buffer, rewritten when the sky changes and grown only when it outgrows it.

import { attribute, float, mix, positionView, smoothstep, vec4 } from 'three/tsl';
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  LineBasicNodeMaterial,
  LineSegments,
  type Object3D,
} from 'three/webgpu';
import type { LinkFamily } from '../game/model';
import type { Vec3 } from '../game/vec';
import { FAMILY_COLOURS, ROUTE_COLOUR, THREAD } from './look';

const FIRST_CAPACITY = 256;
const VERTICES_PER_THREAD = 2;
const FLOATS_PER_VERTEX = 3;

/** A thread with its ends placed: a way in its family's colour, or a route step when `family` is null. */
export interface ThreadLine {
  readonly from: Vec3;
  readonly to: Vec3;
  readonly family: LinkFamily | null;
}

export class Threads {
  private readonly material = new LineBasicNodeMaterial();
  private readonly lines: LineSegments;
  private capacity = FIRST_CAPACITY;

  constructor() {
    const away = smoothstep(THREAD.fadeFrom, THREAD.fadeTo, positionView.z.negate());
    const brightness = mix(float(THREAD.brightness), float(THREAD.brightness * THREAD.farShare), away);
    this.material.colorNode = vec4(attribute<'vec3'>('colour', 'vec3').mul(brightness), 1);
    this.material.transparent = true;
    this.material.depthWrite = false;
    this.material.blending = AdditiveBlending;
    this.lines = new LineSegments(this.makeGeometry(this.capacity), this.material);
    this.lines.frustumCulled = false;
  }

  get object(): Object3D {
    return this.lines;
  }

  dispose(): void {
    this.lines.geometry.dispose();
    this.material.dispose();
  }

  private makeGeometry(capacity: number): BufferGeometry {
    const size = capacity * VERTICES_PER_THREAD * FLOATS_PER_VERTEX;
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(size), FLOATS_PER_VERTEX));
    geometry.setAttribute('colour', new BufferAttribute(new Float32Array(size), FLOATS_PER_VERTEX));
    return geometry;
  }

  /** Draw exactly `threads`. */
  show(threads: readonly ThreadLine[]): void {
    if (threads.length > this.capacity) {
      while (this.capacity < threads.length) this.capacity *= 2;
      this.lines.geometry.dispose();
      this.lines.geometry = this.makeGeometry(this.capacity);
    }
    const positions = this.lines.geometry.getAttribute('position');
    const colours = this.lines.geometry.getAttribute('colour');
    threads.forEach((thread, i) => {
      const colour = thread.family === null ? ROUTE_COLOUR : FAMILY_COLOURS[thread.family];
      const at = i * VERTICES_PER_THREAD;
      positions.setXYZ(at, ...thread.from);
      positions.setXYZ(at + 1, ...thread.to);
      colours.setXYZ(at, ...colour);
      colours.setXYZ(at + 1, ...colour);
    });
    positions.needsUpdate = true;
    colours.needsUpdate = true;
    this.lines.geometry.setDrawRange(0, threads.length * VERTICES_PER_THREAD);
  }
}
