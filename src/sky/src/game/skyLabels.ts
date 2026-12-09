// The labels of the sky as game state: the plate of the star under the cursor and the areas at the
// constellations of the whole sky. The camera's level comes from the journey, which knows how it framed the
// view; the signals move only when what is labelled changes, so the windows redraw rarely and only place
// the labels every frame.

import { computed, type ReadonlySignal } from '@preact/signals-core';
import { areaLabels, plateFor, type AreaLabel, type Plate } from './labels';
import type { ConstellationInfo, KnowledgeId, KnowledgeView, LargeArea } from './model';
import type { StarStore } from './stars';
import type { Level } from './views';

/** The signals the labels follow. */
export interface LabelSources {
  readonly knowledge: ReadonlySignal<KnowledgeView | null>;
  readonly constellations: ReadonlySignal<readonly ConstellationInfo[]>;
  /** The star named under the cursor, or by the first tap. */
  readonly hinted: ReadonlySignal<KnowledgeId | null>;
  readonly hintedArea: ReadonlySignal<LargeArea | null>;
  /** At which of the three distances the camera is. */
  readonly level: ReadonlySignal<Level>;
}

const NONE: readonly AreaLabel[] = [];

export class SkyLabels {
  /** The stars of the sky, taken again whenever the store says it changed. */
  private readonly shown = computed(() => ({
    revision: this.store.revision.value,
    stars: this.store.all(),
  }));

  /** The plate by the named star; `null` while none is named. */
  readonly plate: ReadonlySignal<Plate | null>;
  /** The area at each constellation; empty unless the eye is at the whole sky. */
  readonly areas: ReadonlySignal<readonly AreaLabel[]>;
  /** The named star is a way from the current one: the game's cursor closes. */
  readonly onWay: ReadonlySignal<boolean>;

  constructor(
    sources: LabelSources,
    private readonly store: StarStore,
  ) {
    this.plate = computed(() => {
      const { stars } = this.shown.value;
      return plateFor(
        sources.hinted.value,
        sources.knowledge.value,
        { get: (id) => stars.find((star) => star.id === id) },
        sources.hintedArea.value,
      );
    });
    this.onWay = computed(() => this.plate.value?.isWay === true);
    this.areas = computed(() =>
      sources.level.value === 'sky' ? areaLabels(sources.constellations.value, this.shown.value.stars) : NONE,
    );
  }
}
