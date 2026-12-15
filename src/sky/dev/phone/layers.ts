// Probe 029, variants c and d: the backdrop and the nebula are drawn in their own pass into a render target
// at a lower pixel ratio, and the full-resolution scene shows that target as an opaque background quad.
// The quad is drawn first and writes no depth, so the stars, halos and ribbons go over it, and bloom, tone
// mapping and FXAA still see the whole composition, as in variant a. The target keeps the frame chain's
// float type, so the gas's brightness above 1 survives to the bloom.

import { positionGeometry, texture, vec4 } from 'three/tsl';
import {
  Color,
  HalfFloatType,
  LinearFilter,
  Mesh,
  MeshBasicNodeMaterial,
  PlaneGeometry,
  RenderTarget,
  Scene,
  UnsignedByteType,
  type Camera,
  type Renderer,
} from 'three/webgpu';
import { SPACE_COLOUR } from '../../src/engine/look';
import type { FrameChainKind } from '../../src/game/quality';

/** Before everything else the full-resolution scene draws. */
const QUAD_ORDER = -10;

export class BackLayer {
  /** What the low-resolution pass draws: put the backdrop and the nebula here. */
  readonly scene = new Scene();
  /** The quad for the full-resolution scene. */
  readonly quad: Mesh;
  private readonly target: RenderTarget;
  private readonly material = new MeshBasicNodeMaterial();

  constructor(chain: FrameChainKind) {
    this.scene.background = new Color(SPACE_COLOUR);
    this.target = new RenderTarget(1, 1, {
      type: chain === 'hdr' ? HalfFloatType : UnsignedByteType,
      depthBuffer: true,
      generateMipmaps: false,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
    });
    // The plane is two units wide: its own positions are the clip-space corners.
    this.material.vertexNode = vec4(positionGeometry.xy, 0, 1);
    this.material.colorNode = vec4(texture(this.target.texture).rgb, 1);
    this.material.depthTest = false;
    this.material.depthWrite = false;
    this.quad = new Mesh(new PlaneGeometry(2, 2), this.material);
    this.quad.renderOrder = QUAD_ORDER;
    this.quad.frustumCulled = false;
  }

  /** The target's size in pixels. */
  get size(): { width: number; height: number } {
    return { width: this.target.width, height: this.target.height };
  }

  setSize(width: number, height: number): void {
    this.target.setSize(width, height);
  }

  /** Draw the low-resolution pass; call before the frame chain renders. */
  render(renderer: Renderer, camera: Camera): void {
    const before = renderer.getRenderTarget();
    renderer.setRenderTarget(this.target);
    renderer.render(this.scene, camera);
    renderer.setRenderTarget(before);
  }

  dispose(): void {
    this.quad.geometry.dispose();
    this.material.dispose();
    this.target.dispose();
  }
}
