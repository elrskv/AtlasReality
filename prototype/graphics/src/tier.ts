// Quality tiers. "full" draws through WebGPU, "simple" forces the WebGL 2 backend of the same renderer.
// "max" (probe 022) is "full" plus everything the web can still give: light through the dust of the nebula,
// the nebula lighting the model, shadows, temporal anti-aliasing, lens effects.
// The tier is chosen automatically (WebGPU present -> full) or by ?tier=full|simple|max in the address.
// In the max tier single effects are switched off by ?off=light,env,shadows,traa,lens (to measure their cost);
// the haze is off and is switched on by ?haze.

export type TierName = 'full' | 'simple' | 'max';

export interface Tier {
  name: TierName;
  forceWebGL: boolean;
  maxPixelRatio: number;
  msaaSamples: number;      // multisampling of the scene pass
  fxaa: boolean;            // post anti-aliasing instead of MSAA
  backgroundStars: number;  // computed on the GPU
  nebulaVoxels: number;     // edge of the 3D noise texture
  nebulaSteps: number;      // ray-marching steps per pixel
  depthOfField: boolean;
  sunSegments: number;
  nebulaDetail: boolean;    // animated fine noise that erodes the cloud edges, evaluated per ray step
  // Probe 022.
  nebulaLight: boolean;     // light volume: the star's light goes through the dust and casts shadows inside the cloud
  haze: boolean;            // a faint haze between the clouds that shows the beams of light
  nebulaEnv: boolean;       // the model is lit by the nebula itself (a cube map ray-marched from the model)
  shadows: boolean;         // the star casts shadows on the model
  traa: boolean;            // temporal reprojection anti-aliasing instead of MSAA
  lens: boolean;            // lens flare ghosts, lens dirt, chromatic aberration, film grain
}

const tiers: Record<TierName, Tier> = {
  full: {
    name: 'full', forceWebGL: false, maxPixelRatio: 2, msaaSamples: 4, fxaa: false,
    backgroundStars: 400_000, nebulaVoxels: 192, nebulaSteps: 72, depthOfField: true, sunSegments: 160, nebulaDetail: true,
    nebulaLight: false, haze: false, nebulaEnv: false, shadows: false, traa: false, lens: false,
  },
  simple: {
    name: 'simple', forceWebGL: true, maxPixelRatio: 1.25, msaaSamples: 0, fxaa: true,
    backgroundStars: 80_000, nebulaVoxels: 64, nebulaSteps: 26, depthOfField: false, sunSegments: 64, nebulaDetail: false,
    nebulaLight: false, haze: false, nebulaEnv: false, shadows: false, traa: false, lens: false,
  },
  max: {
    name: 'max', forceWebGL: false, maxPixelRatio: 2, msaaSamples: 0, fxaa: false,
    backgroundStars: 600_000, nebulaVoxels: 256, nebulaSteps: 96, depthOfField: true, sunSegments: 200, nebulaDetail: true,
    nebulaLight: true, haze: false, nebulaEnv: true, shadows: true, traa: true, lens: true,
  },
};

export const switchable = ['light', 'env', 'shadows', 'traa', 'lens'] as const;

export function pickTier(): Tier {
  const q = new URLSearchParams(location.search);
  const asked = q.get('tier');
  const base = asked === 'full' || asked === 'simple' || asked === 'max' ? tiers[asked] : ('gpu' in navigator ? tiers.full : tiers.simple);
  const tier = { ...base };
  if (tier.name === 'max') {
    const off = new Set((q.get('off') ?? '').split(',').filter(Boolean));
    if (off.has('light')) tier.nebulaLight = false;
    if (q.has('haze')) tier.haze = true; // tried and left off: it fogs the sky instead of showing beams
    if (off.has('env')) tier.nebulaEnv = false;
    if (off.has('shadows')) tier.shadows = false;
    if (off.has('traa')) { tier.traa = false; tier.msaaSamples = 4; }
    if (off.has('lens')) tier.lens = false;
  }
  return tier;
}
