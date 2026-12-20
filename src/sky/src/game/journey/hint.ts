// The star named under the cursor, or by the first tap on the phone (§46), and — for a way from the fog,
// which comes without one — its large area, asked once per knowledge (spec F001, clarification 4).

import { signal, type ReadonlySignal } from '@preact/signals-core';
import type { KnowledgeId, KnowledgeView, LargeArea } from '../core/model';
import type { AtlasApi } from '../core/ports';
import { AreaMemory } from '../sky/ways';

export class Hint {
  private readonly named = signal<KnowledgeId | null>(null);
  private readonly area = signal<LargeArea | null>(null);
  private readonly areas: AreaMemory;

  private readonly byTouch = signal(false);

  readonly star: ReadonlySignal<KnowledgeId | null> = this.named;
  readonly largeArea: ReadonlySignal<LargeArea | null> = this.area;
  /** The star is named by a touch (a chosen way, F001 1.4), not by a cursor over it. */
  readonly chosen: ReadonlySignal<boolean> = this.byTouch;

  constructor(api: AtlasApi) {
    this.areas = new AreaMemory(api);
  }

  /**
   * Name `id` (`null` — nothing); `view` is the current star, whose ways tell which are from the fog;
   * `touched` — the name comes from a touch (the way is chosen, not just under a cursor).
   */
  name(id: KnowledgeId | null, view: KnowledgeView | null, touched = false): void {
    this.byTouch.value = id !== null && touched;
    if (id === this.named.value) return;
    this.named.value = id;
    this.area.value = null;
    const fog = view?.ways.some((way) => way.to === id && way.family === null) ?? false;
    if (id === null || !fog) return;
    void this.areas.areaOf(id).then((area) => {
      if (this.named.value === id) this.area.value = area;
    });
  }
}
