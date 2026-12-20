// The traveller (game design, section 4: «Где я?»): a spark at the current star that runs along the
// thread in a flight. The game moves it; the engine only draws it where the game says.

import { exp, float, sin, uniform, uv, vec4 } from 'three/tsl';
import { AdditiveBlending, Sprite, SpriteNodeMaterial, type Object3D } from 'three/webgpu';
import type { MutableVec } from '../../game/camera/camera';
import { KNOWLEDGE_STAR, TRAVELLER } from '../core/look';

/** How sharply the spark's light falls off from its centre. */
const SPARK_FALLOFF = 9;
/** Drawn after the stars, so the spark sits on the star it stands at. */
const TRAVELLER_ORDER = 2;

export class Traveller {
  private readonly material = new SpriteNodeMaterial();
  private readonly sprite: Sprite;
  private readonly elapsed = uniform(0);

  constructor() {
    const r = uv().sub(0.5).length().mul(2);
    const pulse = float(1).add(
      sin(this.elapsed.mul(TRAVELLER.pulseSpeed * Math.PI * 2)).mul(TRAVELLER.pulseDepth),
    );
    const light = exp(r.mul(r).mul(-SPARK_FALLOFF)).mul(pulse);
    // Additive blending weighs the colour by alpha: alpha 1 keeps the falloff as written.
    this.material.colorNode = vec4(
      float(1)
        .mul(light)
        .mul(vec4(...TRAVELLER.colour, 1).xyz),
      1,
    );
    this.material.transparent = true;
    this.material.depthWrite = false;
    this.material.blending = AdditiveBlending;
    // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment -- the WebGPU material of a Sprite; three's types do not derive it from SpriteMaterial.
    this.sprite = new Sprite(this.material);
    this.sprite.scale.setScalar(TRAVELLER.size);
    this.sprite.renderOrder = TRAVELLER_ORDER;
    this.sprite.visible = false;
  }

  get object(): Object3D {
    return this.sprite;
  }

  /**
   * Stand at `at` and pulse on; hidden when `shown` is false. The spark stands out of the star towards
   * `eye`, so the sphere of the largest star — or of the star in close-up, `grown` units across — does not
   * hide it. Runs every frame: nothing is created.
   */
  update(seconds: number, at: MutableVec, shown: boolean, eye: MutableVec, grown = 0): void {
    this.elapsed.value += seconds;
    this.sprite.visible = shown;
    const dx = eye.x - at.x;
    const dy = eye.y - at.y;
    const dz = eye.z - at.z;
    const clear = Math.max(KNOWLEDGE_STAR.maxRadius, grown);
    const out = clear / Math.max(Math.hypot(dx, dy, dz), clear);
    this.sprite.position.set(at.x + dx * out, at.y + dy * out, at.z + dz * out);
  }

  dispose(): void {
    this.material.dispose();
  }
}
