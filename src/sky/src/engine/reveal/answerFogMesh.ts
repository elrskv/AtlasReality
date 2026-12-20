// The answer's fog on the sky (F001 1.4, clarification 27): one box round the fog's parts, drawn by marching
// a ray through the parts (`fogNodes.ts`). The game keeps where the parts stand and how thick they are
// (`game/answerFog.ts`); here they are copied into uniforms once a frame, and the box follows them. With no fog
// the box is hidden and costs nothing. It stands behind the stars and the ribbons, like the nebula: in the
// full tier in the one scene (drawn after the nebula and before every star), in the simple tier in the back
// layer, under the stars' layer. It needs the nebula's volume, so it is built once that is made (`attach`).

import { uniform, uniformArray } from 'three/tsl';
import {
  BackSide,
  BoxGeometry,
  CustomBlending,
  Mesh,
  MeshBasicNodeMaterial,
  OneFactor,
  OneMinusSrcAlphaFactor,
  type Object3D,
  type Texture,
  Vector3,
  Vector4,
} from 'three/webgpu';
import { FOG_PARTS, type FogState, type FogView } from '../../game/reveal/answerFog';
import { fogMarch } from './fogNodes';
import { ANSWER_FOG } from '../core/look';

/** Drawn after the backdrop (−2) and the nebula (−1), before the stars (0). */
const FOG_ORDER = -0.5;

/** What shows the fog: the parts and where the fog is in its life (an `AnswerFog` is one). */
export interface FogSource {
  readonly view: FogView;
  readonly state: FogState;
}

export class AnswerFogMesh {
  private readonly bodies = Array.from({ length: FOG_PARTS }, () => new Vector4());
  private readonly densities = new Array<number>(FOG_PARTS).fill(0);
  private readonly bodyNode = uniformArray<'vec4'>(this.bodies, 'vec4');
  private readonly densityNode = uniformArray<'float'>(this.densities, 'float');
  private readonly boxMin = uniform(new Vector3());
  private readonly boxMax = uniform(new Vector3());
  private readonly elapsed = uniform(0);
  private readonly material = new MeshBasicNodeMaterial();
  private readonly mesh = new Mesh(new BoxGeometry(1, 1, 1), this.material);
  private source: FogSource | null = null;
  private ready = false;
  private warming = false;

  /** `steps`: how many steps the ray marches through the box (`TIER_LOOK[..].fogSteps`). */
  constructor(private readonly steps: number) {
    this.material.side = BackSide;
    this.material.transparent = true;
    // The march returns light already premultiplied by its opacity: blend it as it is, as the nebula does.
    this.material.blending = CustomBlending;
    this.material.blendSrc = OneFactor;
    this.material.blendDst = OneMinusSrcAlphaFactor;
    this.material.depthWrite = false;
    this.mesh.renderOrder = FOG_ORDER;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  get object(): Object3D {
    return this.mesh;
  }

  /** Whether the box is drawn now. */
  get visible(): boolean {
    return this.mesh.visible;
  }

  /** Build the shader over the nebula's `volume`: from now on the fog can be shown. */
  attach(volume: Texture): void {
    if (this.ready) return;
    this.material.colorNode = fogMarch(
      volume,
      {
        bodies: this.bodyNode,
        densities: this.densityNode,
        boxMin: this.boxMin,
        boxMax: this.boxMax,
        elapsed: this.elapsed,
      },
      this.steps,
    );
    this.material.needsUpdate = true;
    this.ready = true;
  }

  /** Show the fog `source` stands for from now on, or none (`null`). The source's arrays are read every frame. */
  show(source: FogSource | null): void {
    this.source = source;
  }

  /**
   * The box is drawn though there is no fog, with no density, so that the renderer builds its shader (the
   * loading screen's compile): the first fog then costs no pause. Off again: the box follows the fog.
   */
  warm(on: boolean): void {
    this.warming = on;
    this.mesh.visible = on && this.ready;
    if (on) this.mesh.scale.setScalar(1);
  }

  /** Copy the fog's parts into the uniforms and fit the box round those that show. Allocates nothing. */
  update(seconds: number): void {
    this.elapsed.value += seconds;
    const source = this.source;
    if (this.warming) return;
    if (!this.ready || source === null || source.state === 'none') {
      this.mesh.visible = false;
      return;
    }
    this.mesh.visible = this.copy(source.view);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }

  /** The parts into the uniforms, the box round the thick ones; whether any part is thick at all. */
  private copy(view: FogView): boolean {
    const low = this.boxMin.value;
    const high = this.boxMax.value;
    low.set(Infinity, Infinity, Infinity);
    high.set(-Infinity, -Infinity, -Infinity);
    let any = false;
    for (let i = 0; i < FOG_PARTS; i++) {
      const density = view.densities[i] ?? 0;
      const radius = view.radii[i] ?? 0;
      const x = view.centres[i * 3] ?? 0;
      const y = view.centres[i * 3 + 1] ?? 0;
      const z = view.centres[i * 3 + 2] ?? 0;
      this.densities[i] = density;
      this.bodies[i]?.set(x, y, z, radius);
      if (density <= 0 || radius <= 0) continue;
      any = true;
      const reach = radius * ANSWER_FOG.boxMargin;
      low.set(Math.min(low.x, x - reach), Math.min(low.y, y - reach), Math.min(low.z, z - reach));
      high.set(Math.max(high.x, x + reach), Math.max(high.y, y + reach), Math.max(high.z, z + reach));
    }
    if (!any) return false;
    this.mesh.position.set((low.x + high.x) / 2, (low.y + high.y) / 2, (low.z + high.z) / 2);
    this.mesh.scale.set(high.x - low.x, high.y - low.y, high.z - low.z);
    return true;
  }
}
