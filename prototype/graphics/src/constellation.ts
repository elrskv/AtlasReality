// A handful of fake named stars (no service, no database) joined into a constellation.
// Name of the current star is always shown; others only under the cursor (author's decision, §46).
import * as THREE from 'three/webgpu';
import { Fn, vec3, vec4, uv, exp, float, time, sin, uniform } from 'three/tsl';

export interface NamedStar {
  name: string;
  position: THREE.Vector3;
  color: THREE.Color;
  size: number;
  label: HTMLDivElement;
}

const stars: Array<[string, [number, number, number], number, number]> = [
  // name, position, colour (hex), size
  ['Свет', [0, 0, 0], 0xffd2a0, 0],                 // the central star: the procedural model
  ['Электромагнетизм', [-62, 18, -40], 0x9fc4ff, 3.2],
  ['Фотон', [-28, 34, 46], 0xcfe0ff, 2.6],
  ['Скорость света', [70, 26, -58], 0xfff1d8, 2.9],
  ['Оптика', [52, -22, 60], 0xffc98a, 2.4],
  ['Фотосинтез', [-96, -30, 20], 0xa8ffd0, 2.7],
  ['Радуга', [18, 48, -110], 0xffb0d8, 2.5],
  ['Зрение', [110, -8, 22], 0xb8d0ff, 2.3],
];
const links: Array<[number, number]> = [[0, 1], [0, 2], [0, 3], [0, 4], [1, 5], [2, 6], [3, 6], [4, 7], [1, 2]];

export function createConstellation(scene: THREE.Scene, labels: HTMLElement): NamedStar[] {
  const out: NamedStar[] = [];
  const pulse = uniform(0.0);
  for (const [name, p, hex, size] of stars) {
    const position = new THREE.Vector3(...p);
    const color = new THREE.Color(hex);
    const label = document.createElement('div');
    label.className = 'label';
    label.textContent = name;
    labels.appendChild(label);
    out.push({ name, position, color, size, label });
    if (size === 0) continue;

    const c = uniform(color.clone());
    const mat = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    mat.colorNode = Fn(() => {
      const d = uv().sub(0.5).length().mul(2);
      const core = exp(d.mul(d).mul(-60)).mul(14);           // a hot HDR core that blooms
      const halo = exp(d.mul(-6.5)).mul(0.6);
      const spikes = exp(uv().x.sub(0.5).abs().mul(-90)).add(exp(uv().y.sub(0.5).abs().mul(-90)))
        .mul(exp(d.mul(-3.0))).mul(0.5);
      const breathe = sin(time.mul(0.8).add(float(position.x))).mul(0.2).add(1).add(pulse);
      return vec4(c.mul(core.add(halo).add(spikes)).mul(breathe), 1);
    })();
    // The spikes turn slowly, each star its own way.
    mat.rotationNode = time.mul(position.x > 0 ? 0.12 : -0.09);
    const sprite = new THREE.Sprite(mat);
    sprite.position.copy(position);
    sprite.scale.setScalar(size * 6);
    scene.add(sprite);
  }

  // Links: thin lines with an HDR colour, brighter towards the stars.
  const pts: number[] = [];
  for (const [a, b] of links) pts.push(...out[a].position.toArray(), ...out[b].position.toArray());
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const lineMat = new THREE.LineBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  lineMat.colorNode = vec4(vec3(0.35, 0.55, 1.0).mul(0.16), 1);
  scene.add(new THREE.LineSegments(geo, lineMat));
  return out;
}

const tmp = new THREE.Vector3();

/** Places the HTML labels under the stars; hovered is the star under the cursor (or -1). */
export function placeLabels(list: NamedStar[], camera: THREE.Camera, w: number, h: number, current: number, hovered: number) {
  list.forEach((s, i) => {
    tmp.copy(s.position).project(camera);
    const visible = tmp.z < 1 && Math.abs(tmp.x) < 1.2 && Math.abs(tmp.y) < 1.2;
    const x = (tmp.x * 0.5 + 0.5) * w;
    const y = (-tmp.y * 0.5 + 0.5) * h;
    // Under the disc: its radius on screen (sun radius 10; named stars are points) plus a gap.
    const dist = camera.position.distanceTo(s.position);
    const fov = (camera as THREE.PerspectiveCamera).fov ?? 48;
    const worldR = i === 0 ? 10 : 0;
    const offset = worldR / (Math.max(dist, 1) * Math.tan((fov * Math.PI) / 360)) * (h / 2) + 14;
    s.label.style.left = `${x}px`;
    s.label.style.top = `${y + offset}px`;
    s.label.classList.toggle('current', i === current);
    s.label.classList.toggle('on', visible && (i === current || i === hovered));
    if (!visible) s.label.classList.remove('current');
  });
}

/** Index of the star nearest to the screen point within `radius` pixels, or -1. */
export function pick(list: NamedStar[], camera: THREE.Camera, w: number, h: number, px: number, py: number, radius = 28): number {
  let best = -1, bestD = radius;
  list.forEach((s, i) => {
    tmp.copy(s.position).project(camera);
    if (tmp.z >= 1) return;
    const d = Math.hypot((tmp.x * 0.5 + 0.5) * w - px, (-tmp.y * 0.5 + 0.5) * h - py);
    if (d < bestD) { bestD = d; best = i; }
  });
  return best;
}
