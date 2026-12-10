// Probe 027, the flow mode: motes drifting along the inactive ways. One instanced sprite mesh holds every
// mote of every way; each mote sits at `fract(seed + time * speed)` of its link, worked out in the vertex
// stage, so the CPU does nothing per frame. They are faint, tinted by the neighbour, and fade towards its star.

import { exp, fract, instancedBufferAttribute, mix, sin, smoothstep, uv, vec3, vec4 } from 'three/tsl';
import {
  AdditiveBlending,
  InstancedBufferAttribute,
  Sprite,
  SpriteNodeMaterial,
  type UniformNode,
} from 'three/webgpu';
import { seededRandom } from '../../src/engine/random';
import type { LinkSpec } from './data';

/** Speed of a mote along its link, world units per second: the least and the spread. */
const SPEED = { least: 10, spread: 12 } as const;
/** Size of a mote, world units. */
const SIZE = { least: 0.9, spread: 0.8 } as const;
/** How far a mote strays off its link, world units. */
const STRAY = 1.3;
const FAR_SHARE = 0.25;

interface MoteData {
  readonly from: InstancedBufferAttribute;
  readonly to: InstancedBufferAttribute;
  /** Per mote: where it starts along the link (0-1), its speed (links per second), its size, its twinkle phase. */
  readonly mote: InstancedBufferAttribute;
  readonly stray: InstancedBufferAttribute;
  readonly colour: InstancedBufferAttribute;
}

/** The attributes of every mote: `perLink` motes on each link, made once from a fixed seed. */
function moteData(links: readonly LinkSpec[], perLink: number): MoteData {
  const count = links.length * perLink;
  const from = new InstancedBufferAttribute(new Float32Array(count * 3), 3);
  const to = new InstancedBufferAttribute(new Float32Array(count * 3), 3);
  const mote = new InstancedBufferAttribute(new Float32Array(count * 4), 4);
  const stray = new InstancedBufferAttribute(new Float32Array(count * 3), 3);
  const colour = new InstancedBufferAttribute(new Float32Array(count * 3), 3);
  const random = seededRandom(99);
  links.forEach((link, l) => {
    const length = Math.hypot(
      link.to[0] - link.from[0],
      link.to[1] - link.from[1],
      link.to[2] - link.from[2],
    );
    for (let m = 0; m < perLink; m++) {
      const i = l * perLink + m;
      from.setXYZ(i, ...link.from);
      to.setXYZ(i, ...link.to);
      const speed = (SPEED.least + SPEED.spread * random()) / length;
      mote.setXYZW(i, random(), speed, SIZE.least + SIZE.spread * random(), random() * 6.28);
      stray.setXYZ(
        i,
        (random() - 0.5) * 2 * STRAY,
        (random() - 0.5) * 2 * STRAY,
        (random() - 0.5) * 2 * STRAY,
      );
      colour.setXYZ(i, ...link.colour);
    }
  });
  return { from, to, mote, stray, colour };
}

export function makeMotes(
  links: readonly LinkSpec[],
  perLink: number,
  gain: number,
  time: UniformNode<'float'>,
): Sprite {
  const data = moteData(links, perLink);
  const a = instancedBufferAttribute<'vec3'>(data.from, 'vec3');
  const b = instancedBufferAttribute<'vec3'>(data.to, 'vec3');
  const s = instancedBufferAttribute<'vec4'>(data.mote, 'vec4');
  const jitter = instancedBufferAttribute<'vec3'>(data.stray, 'vec3');
  const hue = instancedBufferAttribute<'vec3'>(data.colour, 'vec3');
  const along = fract(s.x.add(time.mul(s.y)));
  const material = new SpriteNodeMaterial();
  material.positionNode = mix(a, b, along).add(jitter.mul(along.mul(0.7).add(0.3)));
  material.scaleNode = s.z;
  const q = uv().sub(0.5).mul(2);
  const edges = smoothstep(0, 0.14, along).mul(smoothstep(1, 0.94, along));
  const twinkle = sin(time.mul(3).add(s.w)).mul(0.25).add(0.75);
  const light = exp(q.dot(q).mul(-5))
    .mul(mix(1, FAR_SHARE, along))
    .mul(edges)
    .mul(twinkle)
    .mul(gain);
  material.colorNode = vec4(vec3(hue).mul(light), 1);
  material.transparent = true;
  material.depthWrite = false;
  material.blending = AdditiveBlending;
  // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment -- the WebGPU material of a Sprite, as in knowledgeStars.ts.
  const sprite = new Sprite(material);
  sprite.count = links.length * perLink;
  sprite.frustumCulled = false;
  return sprite;
}
