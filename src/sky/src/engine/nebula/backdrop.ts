// The backdrop: a far sphere of small stars, thicker in the band of a galaxy, twinkling (task T08). It does not
// turn: the sky of probe 021 turned by itself, F001 does not carry that over (clarification 5). Every star is an instance of one sprite; positions, colours and sizes are made once
// from a fixed seed, so the sky is the same on every visit.

import { exp, float, instancedBufferAttribute, sin, uniform, uv, vec4 } from 'three/tsl';
import {
  AdditiveBlending,
  Group,
  InstancedBufferAttribute,
  Sprite,
  SpriteNodeMaterial,
  type Object3D,
  type Vector3,
} from 'three/webgpu';
import { BACKDROP } from '../core/look';
import { seededRandom } from '../core/random';

const SEED = 20_261_209;
/** How sharply a star's light falls off from its centre. */
const CORE_FALLOFF = 9;
/** Transparent objects draw by `renderOrder`: the backdrop first, so the nebula's gas covers it. */
const BACKDROP_ORDER = -2;
/** Star colours from cool to warm, linear RGB: blue-white, white, yellow, orange. */
const TEMPERATURES = [
  [0.75, 0.85, 1.25],
  [1.0, 1.0, 1.05],
  [1.15, 1.0, 0.8],
  [1.2, 0.8, 0.55],
] as const;
/**
 * Brightness, a power law as in probe 021: a floor, a soft spread over many faint stars, and a rare few
 * far above 1 that bloom.
 */
const FAINT = { floor: 0.05, gain: 0.55, power: 3 } as const;
const BRIGHT = { gain: 30, power: 60 } as const;

interface StarData {
  readonly positions: Float32Array;
  readonly colours: Float32Array;
  /** Per star: size in pixels, twinkle phase. */
  readonly shapes: Float32Array;
}

/**
 * A point on the sphere: in the band around a tilted great circle, or anywhere. In the band the height
 * over its circle is a cubed even number, so the stars crowd its middle and thin out to the sides.
 */
function direction(random: () => number, inBand: boolean): [number, number, number] {
  const longitude = random() * 2 * Math.PI;
  const even = 2 * random() - 1;
  const y = inBand ? even ** 3 * BACKDROP.bandWidth : even;
  const across = Math.sqrt(1 - y * y);
  const x = across * Math.cos(longitude);
  const z = across * Math.sin(longitude);
  // Tilted a little about x, then rolled about z: the band's circle passes about 23° from where the eye
  // first looks (the sky orbit, a little below −z), inside the 27.5° half field of view, so it crosses the
  // upper part of the first view slantwise, as in probe 021.
  const tilt = BACKDROP.bandTilt;
  const ty = y * Math.cos(tilt) - z * Math.sin(tilt);
  const tz = y * Math.sin(tilt) + z * Math.cos(tilt);
  const roll = BACKDROP.bandRoll;
  return [x * Math.cos(roll) - ty * Math.sin(roll), x * Math.sin(roll) + ty * Math.cos(roll), tz];
}

function makeStars(count: number): StarData {
  const random = seededRandom(SEED);
  const positions = new Float32Array(count * 3);
  const colours = new Float32Array(count * 3);
  const shapes = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const [x, y, z] = direction(random, random() < BACKDROP.bandShare);
    positions.set([x * BACKDROP.radius, y * BACKDROP.radius, z * BACKDROP.radius], i * 3);
    const u = random();
    const brightness = FAINT.floor + FAINT.gain * u ** FAINT.power + BRIGHT.gain * u ** BRIGHT.power;
    const tone = TEMPERATURES[Math.floor(random() * TEMPERATURES.length)] ?? TEMPERATURES[1];
    colours.set([tone[0] * brightness, tone[1] * brightness, tone[2] * brightness], i * 3);
    // A bright star reads bigger, not only whiter.
    const size = Math.min(
      BACKDROP.minPixels + BACKDROP.pixelsPerShine * Math.sqrt(brightness),
      BACKDROP.maxPixels,
    );
    shapes.set([size, random() * 2 * Math.PI], i * 2);
  }
  return { positions, colours, shapes };
}

export class Backdrop {
  private readonly group = new Group();
  private readonly material = new SpriteNodeMaterial();
  private readonly elapsed = uniform(0);
  /** Radians of view per pixel of the screen: sizes in pixels become sizes on the sky. */
  private readonly pixelAngle = uniform(0);
  private readonly attributes: readonly InstancedBufferAttribute[];

  constructor(count: number) {
    const stars = makeStars(count);
    const positions = new InstancedBufferAttribute(stars.positions, 3);
    const colours = new InstancedBufferAttribute(stars.colours, 3);
    const shapes = new InstancedBufferAttribute(stars.shapes, 2);
    this.attributes = [positions, colours, shapes];
    const position = instancedBufferAttribute<'vec3'>(positions, 'vec3');
    const colour = instancedBufferAttribute<'vec3'>(colours, 'vec3');
    const shape = instancedBufferAttribute<'vec2'>(shapes, 'vec2');

    const twinkle = float(1).add(
      sin(this.elapsed.mul(BACKDROP.twinkleSpeed).add(shape.y)).mul(BACKDROP.twinkleDepth),
    );
    const centre = uv().sub(0.5).length().mul(2);
    const light = exp(centre.mul(centre).mul(-CORE_FALLOFF));

    this.material.positionNode = position;
    this.material.scaleNode = shape.x.mul(this.pixelAngle);
    this.material.sizeAttenuation = false;
    // Additive blending weighs the colour by alpha: alpha 1 keeps the falloff as written.
    this.material.colorNode = vec4(colour.mul(twinkle).mul(light), 1);
    this.material.transparent = true;
    this.material.depthWrite = false;
    this.material.blending = AdditiveBlending;

    // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment -- the WebGPU material of a Sprite; three's types do not derive it from SpriteMaterial.
    const sprite = new Sprite(this.material);
    sprite.count = count;
    sprite.frustumCulled = false;
    sprite.renderOrder = BACKDROP_ORDER;
    this.group.add(sprite);
  }

  get object(): Object3D {
    return this.group;
  }

  /** The screen changed: `radiansPerPixel` is the vertical field of view over the height in pixels. */
  setPixelAngle(radiansPerPixel: number): void {
    this.pixelAngle.value = radiansPerPixel;
  }

  /** Advance the twinkle; the sphere stays centred on the camera, as far things do. */
  update(seconds: number, camera: Vector3): void {
    this.elapsed.value += seconds;
    this.group.position.copy(camera);
  }

  dispose(): void {
    this.material.dispose();
    for (const attribute of this.attributes) attribute.dispose();
    this.group.clear();
  }
}
