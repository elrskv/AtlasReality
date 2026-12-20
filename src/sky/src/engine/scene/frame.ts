// The frame chain (task T10): the scene in HDR → bloom → ACES tone mapping → screen. The full tier
// smooths edges with MSAA 4× in the scene pass; the simple tier draws without MSAA and smooths with FXAA
// after tone mapping, where FXAA expects its input. No depth of field: it blurs what the author clicks.

/* eslint-disable @typescript-eslint/no-unsafe-class-instance-assignment -- three's types declare TSL nodes
   as interfaces, so every node passed on trips the rule; the nodes here are three's own. */

import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
import { pass, renderOutput, rtt } from 'three/tsl';
import { RenderPipeline, type Camera, type Node, type Scene, type Renderer } from 'three/webgpu';
import type { FrameChainKind } from '../../game/core/quality';
import { BLOOM, type BloomLook } from '../core/look';

export class FrameChain {
  private readonly pipeline: RenderPipeline;
  /** The nodes that own render targets: the pipeline does not free them. */
  private readonly owners: readonly Node[];

  /**
   * `kind` `rgba8` is the way out for a WebGL 2 context without half-float targets: the scene pass takes the
   * renderer's own target type (`RGBA8`, chosen when the renderer was made), so brightness above 1 is clipped
   * before tone mapping, and there is no bloom (it needs float targets); the stars' own halos glow.
   */
  constructor(
    renderer: Renderer,
    scene: Scene,
    camera: Camera,
    msaaSamples: number,
    kind: FrameChainKind = 'hdr',
    /** The tier's bloom (`TIER_LOOK[tier].bloom`); the dev pages take the full tier's. */
    glowLook: BloomLook = BLOOM,
  ) {
    this.pipeline = new RenderPipeline(renderer);
    const scenePass = pass(scene, camera, { samples: msaaSamples });
    const colour = scenePass.getTextureNode('output');
    const glow =
      kind === 'hdr' ? bloom(colour, glowLook.strength, glowLook.radius, glowLook.threshold) : null;
    const owners: Node[] = glow === null ? [scenePass] : [scenePass, glow];
    const glowing = glow === null ? colour : colour.add(glow);
    if (msaaSamples > 0) {
      this.pipeline.outputNode = glowing;
    } else {
      this.pipeline.outputColorTransform = false;
      // FXAA reads a texture; three would make it half-float, which an `rgba8` context can not draw into, so
      // the tone-mapped picture goes into a target of the renderer's own type (0–1 after tone mapping).
      const toned = rtt(renderOutput(glowing), null, null, { type: renderer.getOutputBufferType() });
      owners.push(toned);
      this.pipeline.outputNode = fxaa(toned);
    }
    this.owners = owners;
  }

  render(): void {
    this.pipeline.render();
  }

  dispose(): void {
    this.pipeline.dispose();
    for (const owner of this.owners) owner.dispose();
  }
}
