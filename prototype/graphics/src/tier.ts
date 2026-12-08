// Two quality tiers. "full" draws through WebGPU, "simple" forces the WebGL 2 backend of the same renderer.
// The tier is chosen automatically (WebGPU present -> full) or by ?tier=full|simple in the address.

export type TierName = 'full' | 'simple';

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
}

const tiers: Record<TierName, Tier> = {
  full: {
    name: 'full', forceWebGL: false, maxPixelRatio: 2, msaaSamples: 4, fxaa: false,
    backgroundStars: 400_000, nebulaVoxels: 192, nebulaSteps: 72, depthOfField: true, sunSegments: 160, nebulaDetail: true,
  },
  simple: {
    name: 'simple', forceWebGL: true, maxPixelRatio: 1.25, msaaSamples: 0, fxaa: true,
    backgroundStars: 80_000, nebulaVoxels: 64, nebulaSteps: 26, depthOfField: false, sunSegments: 64, nebulaDetail: false,
  },
};

export function pickTier(): Tier {
  const asked = new URLSearchParams(location.search).get('tier');
  if (asked === 'full' || asked === 'simple') return tiers[asked];
  return 'gpu' in navigator ? tiers.full : tiers.simple;
}
