// The link ribbons on the sky (task T62; F001 1.3): two meshes, one for the routes and one for the ways with
// the trail, built from the typed arrays of `ribbonBuffers.ts` and drawn with the nodes of `ribbonNodes.ts`
// and `wayNodes.ts`. The buffers are rewritten when the set of links changes, never every frame; every frame
// moves only uniforms (time, the glow under the cursor, the crowd).

import { uniform } from 'three/tsl';
import { BufferAttribute, BufferGeometry, Group, Mesh, type MeshBasicNodeMaterial } from 'three/webgpu';
import type { LinkGlow } from '../../game/sky/linkGlow';
import type { LinkSet } from '../../game/sky/linkSet';
import { EmergenceBook } from '../core/emergence';
import { LINK } from '../core/look';
import { RIBBON_ATTRIBUTE, RibbonBuffers, type RibbonArrays, type RibbonBuffer } from './ribbonBuffers';
import { makePixelAngle, ribbonMaterial, ribbonPosition, routeLook } from './ribbonNodes';
import {
  makeWayCrowd,
  makeWayGlow,
  makeWayTurn,
  NO_SLOT,
  setWayCrowd,
  WAY_GROW_EDGE,
  wayLook,
} from './wayNodes';

/** Which array fills which vertex attribute. */
const ATTRIBUTES: readonly (readonly [string, keyof RibbonArrays])[] = [
  ['position', 'position'],
  [RIBBON_ATTRIBUTE.from, 'from'],
  [RIBBON_ATTRIBUTE.to, 'to'],
  [RIBBON_ATTRIBUTE.shape, 'shape'],
  [RIBBON_ATTRIBUTE.flow, 'flow'],
  [RIBBON_ATTRIBUTE.colour, 'colour'],
  [RIBBON_ATTRIBUTE.emerge, 'emerge'],
];

/** The moments of no answer: every link is whole (the probes' pages draw ribbons without a director). */
const NOTHING_COMES_OUT = new EmergenceBook();

function makeGeometry(buffer: RibbonBuffer): BufferGeometry {
  const geometry = new BufferGeometry();
  for (const [name, key] of ATTRIBUTES) {
    geometry.setAttribute(name, new BufferAttribute(buffer.arrays[key], buffer.layout[name] ?? 1));
  }
  geometry.setIndex(new BufferAttribute(buffer.arrays.index, 1));
  geometry.setDrawRange(0, buffer.indexCount);
  return geometry;
}

export class Ribbons {
  private readonly buffers = new RibbonBuffers();
  private readonly time = uniform(0);
  /** The sky's clock, which the moments of threads coming out of the fog are on (`EmergenceBook.now`). */
  private readonly sky = uniform(0);
  private readonly pixelAngle = makePixelAngle();
  private readonly glow = makeWayGlow();
  private readonly crowd = makeWayCrowd();
  private readonly turn = makeWayTurn();
  private readonly materials: readonly MeshBasicNodeMaterial[];
  private readonly routes: Mesh;
  private readonly ways: Mesh;
  private set: LinkSet | null = null;
  /** The revision of the moments the buffers were last written with. */
  private emergeRevision = -1;
  readonly object = new Group();

  /** `withDashes`: the ways run in dashes (the full tier); without, they are faint still ribbons. */
  constructor(withDashes: boolean) {
    const routes = ribbonMaterial(
      ribbonPosition(LINK.routeHalfWidth, this.pixelAngle),
      routeLook(this.time, this.sky),
    );
    const ways = ribbonMaterial(
      ribbonPosition(LINK.wayHalfWidth, this.pixelAngle),
      wayLook(this.time, this.glow, this.crowd, withDashes, this.turn),
    );
    this.materials = [routes, ways];
    this.routes = new Mesh(makeGeometry(this.buffers.routes), routes);
    this.ways = new Mesh(makeGeometry(this.buffers.ways), ways);
    for (const mesh of [this.routes, this.ways]) {
      mesh.frustumCulled = false;
      this.object.add(mesh);
    }
  }

  /**
   * Draw exactly `set`, the steps of a route coming out of the fog at the moments of `emergence`; nothing
   * happens when the set and the moments are the ones already drawn.
   */
  show(set: LinkSet, emergence: EmergenceBook = NOTHING_COMES_OUT): void {
    this.sky.value = emergence.now;
    if (set === this.set && emergence.revision === this.emergeRevision) return;
    this.set = set;
    this.emergeRevision = emergence.revision;
    const grew = this.buffers.write(set, emergence);
    this.refresh(this.routes, this.buffers.routes, grew);
    this.refresh(this.ways, this.buffers.ways, grew);
  }

  /**
   * Move the time and the lights: the way under the cursor (by its place in the set) and the crowd. `turn`
   * is the turn of the ways (their visibility and the share of their length drawn); whole ways without it.
   */
  update(seconds: number, glow: LinkGlow, turn?: { readonly alpha: number; readonly grow: number }): void {
    this.time.value += seconds;
    this.turn.alpha.value = turn?.alpha ?? 1;
    this.turn.reach.value = (turn?.grow ?? 1) * (1 + WAY_GROW_EDGE);
    const places = this.set?.places;
    this.glow.lighting.value = places?.get(glow.litId) ?? NO_SLOT;
    this.glow.lightingAmount.value = glow.litK;
    this.glow.fading.value = places?.get(glow.fadingId) ?? NO_SLOT;
    this.glow.fadingAmount.value = glow.fadingK;
    setWayCrowd(this.crowd, this.set?.crowded ?? false);
  }

  /** World units per unit of distance per screen pixel: 2·tan(fov/2) / height in pixels. */
  setPixelAngle(value: number): void {
    this.pixelAngle.value = value;
  }

  dispose(): void {
    for (const mesh of [this.routes, this.ways]) mesh.geometry.dispose();
    for (const material of this.materials) material.dispose();
  }

  /** The arrays were made anew: a new geometry follows them; else the same one is told to upload again. */
  private refresh(mesh: Mesh, buffer: RibbonBuffer, grew: boolean): void {
    if (grew) {
      mesh.geometry.dispose();
      mesh.geometry = makeGeometry(buffer);
      return;
    }
    for (const [name] of ATTRIBUTES) {
      const attribute = mesh.geometry.getAttribute(name);
      attribute.needsUpdate = true;
    }
    mesh.geometry.setDrawRange(0, buffer.indexCount);
  }
}
