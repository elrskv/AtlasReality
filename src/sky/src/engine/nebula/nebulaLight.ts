// The light volume of the nebula (task T45; probe 022): for every voxel, how much of the author's star's
// light reaches it through the gas and the dust between. It marches from the voxel towards the star over
// the density volume (no noise is recomputed) and stores the transmittance. The gas's glow and the light it
// scatters are read from it while the nebula is drawn.

import {
  exp,
  float,
  Fn,
  instanceIndex,
  length,
  Loop,
  max,
  smoothstep,
  storageTexture3D,
  texture3D,
  vec3,
  vec4,
} from 'three/tsl';
import {
  ClampToEdgeWrapping,
  HalfFloatType,
  LinearFilter,
  Storage3DTexture,
  type ComputeNode,
  type Node,
  type Renderer,
  type Texture,
} from 'three/webgpu';
import { NEBULA } from '../core/look';

export class NebulaLight {
  private readonly storage: Storage3DTexture;
  private compute: ComputeNode | null = null;

  /** `lightAt`: the star's position in box units (0–1), a uniform the nebula owns. */
  constructor(
    readonly voxels: number,
    private readonly lightAt: Node<'vec3'>,
    private readonly gain: number,
  ) {
    this.storage = new Storage3DTexture(voxels, voxels, voxels);
    this.storage.type = HalfFloatType;
    this.storage.minFilter = LinearFilter;
    this.storage.magFilter = LinearFilter;
    this.storage.generateMipmaps = false;
    this.storage.wrapS = ClampToEdgeWrapping;
    this.storage.wrapT = ClampToEdgeWrapping;
    this.storage.wrapR = ClampToEdgeWrapping;
  }

  /** The transmittance, 0–1, in the red channel. */
  get texture(): Texture {
    return this.storage;
  }

  /** Build the compute pass over the density `volume` (density x, hue y, dust z) and run it once. */
  prepare(renderer: Renderer, volume: Texture): void {
    this.compute = this.build(volume);
    this.relight(renderer);
  }

  /** Recompute the volume for the star's present position; not awaited (the next frame sees it). */
  relight(renderer: Renderer): void {
    if (this.compute) void renderer.compute(this.compute);
  }

  dispose(): void {
    this.storage.dispose();
    this.compute?.dispose();
  }

  private build(volume: Texture): ComputeNode {
    const n = this.voxels;
    const steps = NEBULA.lightSteps;
    const { lightBubbleNear: bubbleNear, lightBubbleFar: bubbleFar } = NEBULA;
    return Fn(() => {
      const cell = vec3(
        float(instanceIndex.mod(n)),
        float(instanceIndex.div(n).mod(n)),
        float(instanceIndex.div(n * n)),
      );
      const p = cell.add(0.5).div(n);
      const toLight = this.lightAt.sub(p);
      const distance = max(length(toLight), 1e-5);
      const direction = toLight.div(distance);
      const step = distance.div(steps);
      const tau = float(0).toVar();
      Loop(steps, ({ i }) => {
        const q = p.add(direction.mul(float(i).add(0.5).mul(step)));
        const gas = texture3D(volume, q).level(float(0));
        // Close to the star the gas does not shade it: it would put the star in its own shadow.
        const open = smoothstep(bubbleNear, bubbleFar, length(q.sub(this.lightAt)));
        const depth = gas.x.mul(NEBULA.absorb).add(gas.z.mul(NEBULA.dustAbsorb)).mul(this.gain);
        tau.addAssign(depth.mul(open).mul(step));
      });
      storageTexture3D(this.storage, cell, vec4(exp(tau.mul(NEBULA.shadowGain).negate()), 0, 0, 1))
        .toWriteOnly()
        .toStack();
    })().compute(n * n * n);
  }
}
