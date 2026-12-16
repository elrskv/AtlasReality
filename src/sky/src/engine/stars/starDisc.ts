// A star as a disc (spec F001 1.4, clarification 28; the idea comes from probe 029, the code is written here —
// article 27). Instead of a 32- or 64-segment sphere each star is one camera-facing quad. Its fragments
// reconstruct the surface normal of a ball from the texture coordinates, paint the plasma onto that normal, and
// fade the outline out over about a pixel and a half, so the edge stays circular however close the camera is
// (a mesh's edge is a polygon). Four vertices per star are drawn, and the disc still carries everything the
// sphere had: the reveal flash, the strain, the light of the author's star, the turning plasma, the close-up.

import {
  cameraFar,
  cameraNear,
  cameraPosition,
  cameraWorldMatrix,
  clamp,
  float,
  fwidth,
  instancedBufferAttribute,
  max,
  positionView,
  sqrt,
  uv,
  vec3,
  vec4,
  viewZToPerspectiveDepth,
} from 'three/tsl';
import { SpriteNodeMaterial, type Node, type UniformNode } from 'three/webgpu';
import { STAR_EMERGE_SECONDS } from '../core/emergence';
import { emergeShare } from '../core/emergenceNodes';
import type { HaloBuffers } from './starHalo';
import { starFace, type Lamp, type StarAttributes } from './starSphere';

/** The quad is this many radii wide from the centre to its side, leaving room for the soft rim. */
const EXTENT = 1.12;
/** The quad is moved this fraction of a radius nearer the eye, about where the ball's face lies, below the halo. */
const TOWARDS_EYE = 0.5;
/** How many pixels wide the fading rim is; below the least coverage a pixel is dropped and writes no depth. */
const RIM_PIXELS = 1.5;
const LEAST_COVERAGE = 0.02;
/** The tangent's square is never less than this share of the radius's: an eye at the surface is no division by 0. */
const LEAST_TANGENT = 0.1;

/** Where a disc stands (from the sprite's own position) and how large its quad is: nodes. */
export interface DiscPlace {
  readonly position: Node<'vec3'>;
  readonly scale: Node<'float'>;
  /** The ball's radius, world units: how far the ball's face lies in front of its rim, for the depth. */
  readonly radius: Node<'float'>;
}

/**
 * The disc stands `TOWARDS_EYE` radii nearer the eye than the star's centre, so a halo at the centre goes
 * behind it; there its flat face must show the ball's silhouette at its true size. A ball of radius r seen
 * from `away` has a silhouette of tangent length sqrt(away² − r²); a plane at axial distance a holds it with
 * radius a·r / tangent. Without this a close-up star would be drawn a tenth too large.
 */
export function discScale(away: number, radius: number): number {
  const tangent = Math.sqrt(Math.max(away * away - radius * radius, LEAST_TANGENT * radius * radius));
  return (2 * EXTENT * radius * Math.max(away - radius * TOWARDS_EYE, 0)) / tangent;
}

/** How far towards the eye the disc stands from the centre of a ball of `radius`, world units. */
export function discOffset(radius: number): number {
  return radius * TOWARDS_EYE;
}

/** The same in nodes, for the instances: the centre, the radius, and the eye (`cameraPosition`). */
export function discPlace(centre: Node<'vec3'>, radius: Node<'float'>): DiscPlace {
  const toEye = cameraPosition.sub(centre);
  const away = toEye.length();
  const offset = radius.mul(TOWARDS_EYE);
  const rr = radius.mul(radius);
  const tangent = sqrt(max(away.mul(away).sub(rr), rr.mul(LEAST_TANGENT)));
  return {
    radius,
    position: centre.add(toEye.div(max(away, 1e-3)).mul(offset)),
    scale: radius
      .mul(2 * EXTENT)
      .mul(max(away.sub(offset), 0))
      .div(tangent),
  };
}

/** What a disc's fragment knows of the ball it shows. */
export interface DiscShape {
  /** The unit normal of the ball at the fragment, in view space and in the world's axes. */
  readonly normalView: Node<'vec3'>;
  readonly normalWorld: Node<'vec3'>;
  /** The normal's share towards the eye, 0 at the rim and 1 at the middle. */
  readonly facing: Node<'float'>;
  /** How much of the pixel the ball covers, 0–1: the rim's anti-aliasing. */
  readonly coverage: Node<'float'>;
}

/** Reads the quad as the visible half of a ball: in view space x and y lie in the quad, z points at the eye. */
export function discShape(): DiscShape {
  const offset = uv().sub(0.5).mul(2.0).mul(EXTENT);
  const distance = sqrt(offset.dot(offset));
  const facing = sqrt(max(float(1).sub(offset.dot(offset)), 0));
  const normalView = vec3(offset, facing);
  // Pixels between this one and the rim, from how fast the distance changes across the screen.
  const rimSlope = fwidth(distance).mul(RIM_PIXELS);
  return {
    normalView,
    facing,
    // The plasma is indexed by the world-space normal, so the camera's matrix turns the view normal back.
    normalWorld: cameraWorldMatrix.mul(vec4(normalView, 0)).xyz,
    coverage: clamp(float(1).sub(distance).div(rimSlope), 0, 1),
  };
}

/**
 * A sprite material that draws a disc at `place`, the ball's colour from `colourOf`. It writes depth, so the
 * halo, the threads and the neighbours stand behind or before it as they do round a sphere.
 */
export function discMaterial(
  place: DiscPlace,
  colourOf: (shape: DiscShape) => Node<'vec3'>,
  /** How much of the disc shows, 0-1: a star coming out of the fog fades in; whole without it. */
  opacity?: Node<'float'>,
): SpriteNodeMaterial {
  const shape = discShape();
  const material = new SpriteNodeMaterial();
  material.positionNode = place.position;
  material.scaleNode = place.scale;
  material.colorNode = vec4(
    colourOf(shape),
    opacity === undefined ? shape.coverage : shape.coverage.mul(opacity),
  );
  // The plane stands TOWARDS_EYE radii in front of the centre; the ball's face at this pixel stands `facing`
  // radii in front of it. A thread to a nearer star thus goes behind the ball's silhouette, not into its face.
  const viewZ = positionView.z.add(shape.facing.sub(TOWARDS_EYE).mul(place.radius));
  material.depthNode = viewZToPerspectiveDepth(viewZ, cameraNear, cameraFar);
  material.transparent = true;
  material.depthWrite = true;
  material.alphaTest = LEAST_COVERAGE;
  return material;
}

/** The disc of the instanced stars: the sphere's own colour over the buffers of the star set. */
export function discStarMaterial(
  buffers: HaloBuffers,
  elapsed: UniformNode<'float'>,
  lamp: Lamp,
): SpriteNodeMaterial {
  const star: StarAttributes = {
    tint: instancedBufferAttribute<'vec4'>(buffers.tints, 'vec4'),
    centre: instancedBufferAttribute<'vec4'>(buffers.centres, 'vec4'),
    reveal: instancedBufferAttribute<'float'>(buffers.reveals, 'float'),
    strain: instancedBufferAttribute<'vec2'>(buffers.strains, 'vec2'),
    emerge: instancedBufferAttribute<'float'>(buffers.emerges, 'float'),
  };
  // A star coming out of the fog grows from nothing and fades in; one whole has a share of 1.
  const share = emergeShare(elapsed, star.emerge, STAR_EMERGE_SECONDS);
  const place = discPlace(star.centre.xyz, star.centre.w.mul(share));
  return discMaterial(
    place,
    (shape) =>
      starFace(
        star,
        {
          local: shape.normalWorld,
          view: shape.normalView,
          toCamera: vec3(0, 0, 1),
          world: shape.normalWorld,
          point: star.centre.xyz.add(shape.normalWorld.mul(star.centre.w)),
        },
        elapsed,
        lamp,
      ),
    share,
  );
}
