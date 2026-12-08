// Probe 022: lens dirt texture, made on the CPU once (no downloaded image): soft specks, smudges and a few streaks.
// The dirt shows only where bright light (the bloom) falls on it.
import * as THREE from 'three/webgpu';

export function makeDirtTexture(size = 512): THREE.DataTexture {
  const data = new Float32Array(size * size * 4);
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const add = (cx: number, cy: number, r: number, a: number, sx = 1, sy = 1) => {
    const x0 = Math.max(0, Math.floor(cx - r * sx)), x1 = Math.min(size - 1, Math.ceil(cx + r * sx));
    const y0 = Math.max(0, Math.floor(cy - r * sy)), y1 = Math.min(size - 1, Math.ceil(cy + r * sy));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = (x - cx) / (r * sx), dy = (y - cy) / (r * sy);
        const d = dx * dx + dy * dy;
        if (d > 1) continue;
        const v = a * (1 - d) ** 2;
        const i = (y * size + x) * 4;
        data[i] += v; data[i + 1] += v * 0.97; data[i + 2] += v * 0.92;
      }
    }
  };
  for (let k = 0; k < 140; k++) add(rnd() * size, rnd() * size, 2 + rnd() * 9, 0.25 + rnd() * 0.6);          // specks
  for (let k = 0; k < 24; k++) add(rnd() * size, rnd() * size, 18 + rnd() * 50, 0.08 + rnd() * 0.12);       // smudges
  for (let k = 0; k < 6; k++) add(rnd() * size, rnd() * size, 40 + rnd() * 70, 0.06, 1, 0.08 + rnd() * 0.1); // streaks
  // 8 bits per channel: float textures are not filterable everywhere in WebGPU.
  const bytes = new Uint8Array(size * size * 4);
  for (let i = 0; i < bytes.length; i++) bytes[i] = (i & 3) === 3 ? 255 : Math.min(255, Math.round(data[i] * 255));
  const tex = new THREE.DataTexture(bytes, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}
