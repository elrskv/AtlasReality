// Probe 024: the map of meaning. Every point is a knowledge placed by UMAP from the vectors of the big model
// (prototype/tools/probe_meaning_map/make_map.py); the colour is its large area, the bright ones are in the author's layer.
// Data: public/meaning/map.bin (float32 x, y, z) and map.json - outside git (titles of the author's stars).
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

const AREAS: Record<string, [string, number]> = {
  math: ['Математика и логика', 0x7fb3ff], physics: ['Физика', 0x4fd1ff], chemistry: ['Химия и вещества', 0x37e0b0],
  space: ['Космос', 0x9d8cff], earth: ['Земля', 0x8bd36a], life: ['Живая природа', 0x4cc36b],
  medicine: ['Медицина и здоровье', 0xff7a8a], mind: ['Психика и поведение', 0xe58bff], language: ['Язык и письменность', 0xffd166],
  tech: ['Техника', 0xb0bec5], society: ['Общество', 0xffa94d], history: ['История', 0xd4a373],
  military: ['Военное дело', 0xc0504d], religion: ['Религия и мифология', 0xf6c28b], philosophy: ['Философия', 0xc9b6ff],
  art: ['Искусство и развлечения', 0xff6fb5], sport: ['Спорт', 0x66e0ff], everyday: ['Культура и быт', 0xe8e1a0],
  '': ['без области', 0x606878],
};

type MapJson = { ids: number[]; area: string[]; title: string[]; author: number[]; metrics: Record<string, number> };

const canvas = document.getElementById('sky') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x03040a);
const camera = new THREE.PerspectiveCamera(55, 1, 0.001, 50);
camera.position.set(0, 0, 1.7);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.autoRotate = true;
controls.autoRotateSpeed = 0.25;

const hud = document.getElementById('hud-line')!;
const tip = document.getElementById('tip')!;
const legend = document.getElementById('legend')!;

function dot(size: number): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.55)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(c);
}

async function main(): Promise<void> {
  const [bin, meta] = await Promise.all([
    fetch('./meaning/map.bin').then((r) => r.arrayBuffer()),
    fetch('./meaning/map.json').then((r) => r.json() as Promise<MapJson>),
  ]);
  const pos = new Float32Array(bin);
  const n = meta.ids.length;
  // A few far islands would shrink the rest: scale so that 98% of the points lie within the unit sphere.
  const radii = Array.from({ length: n }, (_, i) => Math.hypot(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2])).sort((a, b) => a - b);
  const scale = 1 / radii[Math.floor(n * 0.98)];
  for (let i = 0; i < pos.length; i++) pos[i] *= scale;
  const colors = new Float32Array(n * 3);
  const c = new THREE.Color();
  const authorIdx: number[] = [];
  const counts: Record<string, number> = {};
  for (let i = 0; i < n; i++) {
    const a = meta.area[i] in AREAS ? meta.area[i] : '';
    counts[a] = (counts[a] ?? 0) + 1;
    c.setHex(AREAS[a][1]);
    colors.set([c.r, c.g, c.b], i * 3);
    if (meta.author[i]) authorIdx.push(i);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const tex = dot(64);
  const cloud = new THREE.Points(geo, new THREE.PointsMaterial({
    size: 0.012, map: tex, vertexColors: true, transparent: true, opacity: 0.75,
    depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true,
  }));
  scene.add(cloud);

  const apos = new Float32Array(authorIdx.length * 3);
  authorIdx.forEach((i, j) => apos.set(pos.subarray(i * 3, i * 3 + 3), j * 3));
  const ageo = new THREE.BufferGeometry();
  ageo.setAttribute('position', new THREE.BufferAttribute(apos, 3));
  const stars = new THREE.Points(ageo, new THREE.PointsMaterial({
    size: 0.05, map: tex, color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  scene.add(stars);

  // legend: click an area to show it alone
  let only = '';
  const order = Object.keys(AREAS).filter((k) => counts[k]).sort((a, b) => counts[b] - counts[a]);
  for (const k of order) {
    const row = document.createElement('button');
    row.innerHTML = `<i style="background:#${AREAS[k][1].toString(16).padStart(6, '0')}"></i>${AREAS[k][0]} <span>${counts[k]}</span>`;
    row.onclick = () => {
      only = only === k ? '' : k;
      for (let i = 0; i < n; i++) {
        const a = meta.area[i] in AREAS ? meta.area[i] : '';
        const on = !only || a === only;
        c.setHex(AREAS[a][1]);
        const f = on ? 1 : 0.06;
        colors.set([c.r * f, c.g * f, c.b * f], i * 3);
      }
      geo.attributes.color.needsUpdate = true;
      legend.querySelectorAll('button').forEach((b) => b.classList.toggle('dim', !!only && b !== row));
    };
    legend.appendChild(row);
  }

  const m = meta.metrics;
  hud.textContent = `${n.toLocaleString('ru')} знаний · звёзд автора ${authorIdx.length} · ` +
    `из 10 ближайших по вектору на карте рядом ${Math.round(m.shared_of_10_nearest * 100)}% · ` +
    `соседи той же области: на карте ${Math.round(m.same_area_10_nearest_map * 100)}%, случайно ${Math.round(m.same_area_random_pair * 100)}%`;

  // hover: the nearest point to the ray, bright stars first
  const ray = new THREE.Raycaster();
  const mouse = new THREE.Vector2();
  canvas.addEventListener('pointermove', (e) => {
    mouse.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    ray.setFromCamera(mouse, camera);
    ray.params.Points.threshold = 0.02;
    let hit = ray.intersectObject(stars)[0];
    let idx = hit ? authorIdx[hit.index!] : -1;
    if (!hit) {
      ray.params.Points.threshold = 0.006;
      hit = ray.intersectObject(cloud)[0];
      idx = hit ? hit.index! : -1;
    }
    if (idx < 0) { tip.style.display = 'none'; return; }
    const a = meta.area[idx] in AREAS ? meta.area[idx] : '';
    tip.style.display = 'block';
    tip.style.left = `${e.clientX + 14}px`;
    tip.style.top = `${e.clientY + 10}px`;
    tip.innerHTML = `<b>${meta.title[idx]}</b><br><small>${AREAS[a][0]}${meta.author[idx] ? ' · звезда автора' : ''}</small>`;
  });
  canvas.addEventListener('pointerdown', () => { controls.autoRotate = false; });
  (window as unknown as { __shot: (name: string) => void }).__shot = (name: string) => {
    renderer.render(scene, camera);
    fetch(`/__shot?name=${encodeURIComponent(name)}`, { method: 'POST', body: canvas.toDataURL('image/png') });
  };
}

function resize(): void {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();
renderer.setAnimationLoop(() => { controls.update(); renderer.render(scene, camera); });
main().catch((e) => { hud.textContent = String(e); });