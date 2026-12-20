// The back layer of the simple tier's frame (spec F001 1.4, clarification 28; variant D of probe 029): the
// backdrop, the nebula and later the answer's fog are drawn in a scene of their own into a render target at
// a lower pixel ratio; the main scene shows that target as a background quad, drawn first and writing no
// depth, so the stars, halos and ribbons go over it at the screen's density. The frame chain is not touched:
// bloom, tone mapping and FXAA still see the whole composition. The target keeps the chain's colour type, so
// the gas's brightness above 1 reaches the bloom in `hdr`.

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
import type { FrameChainKind } from '../../game/core/quality';
import { SPACE_COLOUR } from '../core/look';

/** Before everything else the main scene draws. */
const QUAD_ORDER = -10;

export class BackLayer {
  /** What the low-resolution pass draws: the backdrop, the nebula. */
  readonly scene = new Scene();
  /** The quad the main scene draws first. */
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

  /** The target's size, pixels. */
  get size(): { width: number; height: number } {
    return { width: this.target.width, height: this.target.height };
  }

  setSize(width: number, height: number): void {
    if (width === this.target.width && height === this.target.height) return;
    this.target.setSize(width, height);
  }

  /** Draw the back pass; call before the frame chain renders. */
  render(renderer: Renderer, camera: Camera): void {
    const before = renderer.getRenderTarget();
    renderer.setRenderTarget(this.target);
    renderer.render(this.scene, camera);
    renderer.setRenderTarget(before);
  }

  dispose(): void {
    this.scene.clear();
    this.quad.geometry.dispose();
    this.material.dispose();
    this.target.dispose();
  }
}
