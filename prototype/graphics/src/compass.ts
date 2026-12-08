// Loaded model: a brass compass (Poly Haven "Seadogs Compass", CC0, glTF 2.0 with PBR textures).
// Lit by the star (point light) and by an HDR environment built from the scene's own palette.
import * as THREE from 'three/webgpu';
import { Fn, vec3, vec4, normalWorld, mx_fractal_noise_float, smoothstep, mix, pow, max, dot, uniform, positionWorld, float } from 'three/tsl';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export async function loadCompass(size: number): Promise<THREE.Object3D> {
  const gltf = await new GLTFLoader().loadAsync('./models/compass/seadogs_compass_2k.gltf');
  const model = gltf.scene;
  // Normalise the size: the longest side becomes `size` world units, centred on its box.
  const box = new THREE.Box3().setFromObject(model);
  const dims = box.getSize(new THREE.Vector3());
  const k = size / Math.max(dims.x, dims.y, dims.z);
  const centre = box.getCenter(new THREE.Vector3());
  model.position.sub(centre);
  const holder = new THREE.Group();
  holder.add(model);
  holder.scale.setScalar(k);
  model.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (m && 'envMapIntensity' in m) m.envMapIntensity = 1.0;
    // Probe 022: the star's shadows on the model (used only when the renderer has shadows on).
    if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; }
  });
  return holder;
}

/**
 * Probe 022: the model lit by the nebula itself. A cube map around the model is ray-marched through the same
 * nebula the player sees (with its flow), plus the star's glow, and is redrawn every few frames as the gas moves.
 * three prefilters it for rough materials (PMREM) after each redraw.
 */
export function makeNebulaEnvironment(
  renderer: THREE.WebGPURenderer,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  march: any,
  origin: THREE.Vector3,
  sunPos: THREE.Vector3,
  size = 64,
) {
  const target = new THREE.CubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: false });
  const cam = new THREE.CubeCamera(0.1, 100, target);
  cam.position.copy(origin);
  const scene = new THREE.Scene();
  const o = uniform(origin.clone());
  const sd = uniform(sunPos.clone().sub(origin).normalize());
  const gain = uniform(1.0);
  const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false });
  mat.colorNode = Fn(() => {
    const d = positionWorld.sub(o).normalize();
    const r = march(o, d, float(1e6), float(0.5));
    const s = max(dot(d, sd), 0.0);
    const glow = vec3(1.0, 0.75, 0.45).mul(pow(s, 600.0).mul(220.0).add(pow(s, 12.0).mul(1.6))).mul(r.a);
    return vec4(vec3(0.004, 0.005, 0.01).add(r.rgb.mul(gain)).add(glow), 1);
  })();
  const sphere = new THREE.Mesh(new THREE.SphereGeometry(5, 48, 24), mat);
  sphere.position.copy(origin);
  scene.add(sphere);
  return {
    texture: target.texture,
    gain,
    update() { cam.update(renderer, scene); },
  };
}

/**
 * HDR environment for image-based lighting: a sphere painted with the nebula's colours and the star's glow,
 * prefiltered by PMREM. No downloaded HDR map: the reflections match the sky the model hangs in.
 */
export function makeEnvironment(renderer: THREE.WebGPURenderer, sunDir: THREE.Vector3): THREE.Texture {
  const scene = new THREE.Scene();
  const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide });
  const sd = uniform(sunDir.clone().normalize());
  mat.colorNode = Fn(() => {
    const d = normalWorld.negate().normalize(); // back side: the normal points inward
    const n = mx_fractal_noise_float(d.mul(2.4), 4, 2.0, 0.5, 1.0);
    const n2 = mx_fractal_noise_float(d.mul(1.3).add(7.0), 3, 2.0, 0.5, 1.0);
    const neb = mix(vec3(0.05, 0.22, 0.42), vec3(0.42, 0.08, 0.26), smoothstep(-0.3, 0.4, n2));
    const band = smoothstep(0.55, 0.0, d.y.abs());
    const cloud = neb.mul(smoothstep(-0.15, 0.55, n)).mul(band.mul(0.7).add(0.25));
    const s = max(dot(d, sd), 0.0);
    const glow = vec3(1.0, 0.75, 0.45).mul(pow(s, 600.0).mul(220.0).add(pow(s, 12.0).mul(1.6)));
    const base = vec3(0.006, 0.008, 0.018);
    return vec4(base.add(cloud).add(glow), 1);
  })();
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 64, 32), mat));
  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromScene(scene, 0, 0.1, 100);
  pmrem.dispose();
  return target.texture;
}
