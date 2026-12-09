// The frame chain (task T10): the scene in HDR → bloom → ACES tone mapping → screen. The full tier
// smooths edges with MSAA 4× in the scene pass; the simple tier draws without MSAA and smooths with FXAA
// after tone mapping, where FXAA expects its input. No depth of field: it blurs what the author clicks.

/* eslint-disable @typescript-eslint/no-unsafe-class-instance-assignment -- three's types declare TSL nodes
   as interfaces, so every node passed on trips the rule; the nodes here are three's own. */

import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
import { pass, renderOutput } from 'three/tsl';
import { RenderPipeline, type Camera, type Node, type Scene, type WebGPURenderer } from 'three/webgpu';
import { BLOOM } from './look';

export class FrameChain {
  private readonly pipeline: RenderPipeline;
  /** The nodes that own render targets: the pipeline does not free them. */
  private readonly owners: readonly Node[];

  constructor(renderer: WebGPURenderer, scene: Scene, camera: Camera, msaaSamples: number) {
    this.pipeline = new RenderPipeline(renderer);
    const scenePass = pass(scene, camera, { samples: msaaSamples });
    const colour = scenePass.getTextureNode('output');
    const glow = bloom(colour, BLOOM.strength, BLOOM.radius, BLOOM.threshold);
    this.owners = [scenePass, glow];
    const glowing = colour.add(glow);
    if (msaaSamples > 0) {
      this.pipeline.outputNode = glowing;
    } else {
      this.pipeline.outputColorTransform = false;
      this.pipeline.outputNode = fxaa(renderOutput(glowing));
    }
  }

  render(): void {
    this.pipeline.render();
  }

  dispose(): void {
    this.pipeline.dispose();
    for (const owner of this.owners) owner.dispose();
  }
}
