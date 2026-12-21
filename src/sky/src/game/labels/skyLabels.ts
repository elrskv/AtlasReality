// The labels of the sky as game state: the plate of the star under the cursor and the areas at the
// constellations of the whole sky. The camera's level comes from the journey, which knows how it framed the
// view; the signals move only when what is labelled changes, so the windows redraw rarely and only place
// the labels every frame.

import { computed, type ReadonlySignal } from '@preact/signals-core';
import { areaLabels, plateFor, type AreaLabel, type Plate, type WayMarks } from './labels';
import type { ConstellationInfo, KnowledgeId, KnowledgeView, LargeArea } from '../core/model';
import type { RouteChoice } from '../sky/routeChoice';
import { labelCandidates, type LabelCandidate } from './starLabels';
import type { StarStore } from '../sky/stars';
import type { Level } from '../camera/views';
import type { WaysShown } from '../sky/ways';

/** The signals the labels follow. */
export interface LabelSources {
  readonly knowledge: ReadonlySignal<KnowledgeView | null>;
  readonly constellations: ReadonlySignal<readonly ConstellationInfo[]>;
  /** The star named under the cursor, or by the first tap. */
  readonly hinted: ReadonlySignal<KnowledgeId | null>;
  readonly hintedArea: ReadonlySignal<LargeArea | null>;
  /** At which of the three distances the camera is. */
  readonly level: ReadonlySignal<Level>;
  /** The star the author stands at, the one he came from, and the ways shown now. */
  readonly standingAt: ReadonlySignal<KnowledgeId | null>;
  readonly cameFrom: ReadonlySignal<KnowledgeId | null>;
  readonly ways: ReadonlySignal<WaysShown | null>;
  /** The route the author walks, the one «дальше по маршруту» reads (`RouteChoice`). */
  readonly choice: RouteChoice;
  /** The second line under the names of the stars that have one (`CardSky.notes`); none without the card. */
  readonly notes?: ReadonlySignal<ReadonlyMap<KnowledgeId, string>>;
  /** The marks of a way (`wayMark`), filled by the assembly: «создано ИИ» in the plate, «✓» in the name. */
  readonly marks?: WayMarks;
  /** The knowledge the `ways` came from: the one shown by a links show, else the star stood at. */
  readonly waysOf?: ReadonlySignal<KnowledgeView | null>;
}

const NONE: readonly AreaLabel[] = [];

export class SkyLabels {
  /** The stars of the sky, taken again whenever the store says it changed. */
  private readonly shown = computed(() => ({
    revision: this.store.revision.value,
    // The fog passing a star moves this, not the revision: a label comes with its star, not at the end.
    concealment: this.store.concealment.value,
    // A star lifted for the reveal but not passed by the fog yet carries no label (`StarStore.lift`).
    stars: this.store.all().filter((star) => !this.store.isConcealed(star.id)),
  }));

  /** The plate by the named star; `null` while none is named. */
  readonly plate: ReadonlySignal<Plate | null>;
  /** The area at each constellation; empty unless the eye is at the whole sky. */
  readonly areas: ReadonlySignal<readonly AreaLabel[]>;
  /** The named star is a way from the current one: the game's cursor closes. */
  readonly onWay: ReadonlySignal<boolean>;
  /**
   * The stars named without the cursor (clarification 25): the current star, the star under the cursor, the
   * stars of the route and the ways. Moves only when that set changes, not with the camera; empty at the
   * whole sky.
   */
  readonly starLabels: ReadonlySignal<readonly LabelCandidate[]>;

  constructor(
    sources: LabelSources,
    private readonly store: StarStore,
  ) {
    this.plate = computed(() => {
      const { stars } = this.shown.value;
      // The current star is named under itself already: no plate repeats it.
      if (sources.hinted.value === sources.standingAt.value) return null;
      return plateFor(
        sources.hinted.value,
        sources.knowledge.value,
        { get: (id) => stars.find((star) => star.id === id) },
        sources.hintedArea.value,
        sources.marks,
      );
    });
    this.starLabels = computed(() => {
      const { stars } = this.shown.value;
      const byId = new Map(stars.map((star) => [star.id, star]));
      return labelCandidates({
        level: sources.level.value,
        standing: sources.standingAt.value,
        standingName: sources.knowledge.value?.star.name ?? null,
        cameFrom: sources.cameFrom.value,
        hinted: sources.hinted.value,
        constellations: sources.constellations.value,
        choice: sources.choice,
        ways: sources.ways.value?.ways ?? [],
        ...(sources.notes === undefined ? {} : { notes: sources.notes.value }),
        ...(sources.marks === undefined ? {} : { marks: sources.marks }),
        ...(sources.waysOf === undefined ? {} : { waysOf: sources.waysOf.value }),
        stars: byId,
      });
    });
    this.onWay = computed(() => this.plate.value?.isWay === true);
    this.areas = computed(() =>
      sources.level.value === 'sky' ? areaLabels(sources.constellations.value, this.shown.value.stars) : NONE,
    );
  }
}
