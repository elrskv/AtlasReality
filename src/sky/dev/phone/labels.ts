// Probe 029: names of the stars as plain DOM text over the canvas, placed by projecting the star's centre
// through the page's camera. Cheap and enough for the probe; the product's labels are its own matter.

import { Vector3, type PerspectiveCamera } from 'three/webgpu';
import type { KnowledgeId } from '../../src/game/model';
import type { Vec3 } from '../../src/game/vec';
import { STARS } from './scene';

export interface Point {
  x: number;
  y: number;
}

/** Where `at` lands on a screen of `width` by `height` CSS pixels; null behind the eye. */
export function screenPoint(
  camera: PerspectiveCamera,
  at: Vec3,
  width: number,
  height: number,
): Point | null {
  const p = new Vector3(...at).project(camera);
  if (p.z >= 1) return null;
  return { x: ((p.x + 1) / 2) * width, y: ((1 - p.y) / 2) * height };
}

export class Labels {
  private readonly nodes = new Map<KnowledgeId, HTMLElement>();
  private shown: ReadonlySet<KnowledgeId> | 'all' = 'all';
  private hot: KnowledgeId | null = null;

  constructor(private readonly host: HTMLElement) {
    for (const star of STARS) {
      const node = document.createElement('div');
      node.textContent = star.name;
      this.host.append(node);
      this.nodes.set(star.id, node);
    }
  }

  /** Name these stars only, or `all`. */
  show(ids: ReadonlySet<KnowledgeId> | 'all'): void {
    this.shown = ids;
  }

  /** The star whose name is drawn bright, or none. */
  highlight(id: KnowledgeId | null): void {
    this.hot = id;
  }

  /** Move every shown label to its star; call once a frame. */
  update(camera: PerspectiveCamera, width: number, height: number): void {
    for (const star of STARS) {
      const node = this.nodes.get(star.id);
      if (node === undefined) continue;
      const point = screenPoint(camera, star.position, width, height);
      const visible =
        point !== null && (this.shown === 'all' || this.shown.has(star.id) || star.id === this.hot);
      node.style.display = visible ? 'block' : 'none';
      node.classList.toggle('hot', star.id === this.hot);
      if (visible) node.style.transform = `translate(${String(point.x + 12)}px, ${String(point.y - 8)}px)`;
    }
  }
}
