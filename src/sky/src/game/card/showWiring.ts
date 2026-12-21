// What the assembly of the links show hands between its parts (spec F002 1.2, task T28). The card, the answer and
// asking are made before the show they call and the show reads them in turn, so they hold a `Late` the assembly
// fills in at the end. No logic: the types and the empty beginning of the one object.

import { signal, type ReadonlySignal, type Signal } from '@preact/signals-core';
import type { KnowledgeId } from '../core/model';
import type { WaysShown } from '../sky/ways';
import type { LinksShow } from './linksShow';

/**
 * What the card and the answer need of parts assembled after them. Until the show is made these answer «no show,
 * no window, nothing busy».
 */
export interface Late {
  /** Shut the open windows, then begin the show of the links of a star («Связи», an outcome); `false` if refused. */
  show: (id: KnowledgeId) => boolean;
  /** «Показать» of a message: the show, else the star's window when the sky no longer shows it (`ShowPress`). */
  press: (id: KnowledgeId) => void;
  /** The question field or the answer window is open. */
  windows: () => boolean;
  /** The sky shows the star of `id` now: only such a star can show its links. */
  onSky: (id: KnowledgeId) => boolean;
  /** The constellation of an answer is showing itself. */
  revealing: () => boolean;
  /** The show holds the camera or its threads fade: the transfer to an answer waits. */
  busy: () => boolean;
  /** The star the show shows, for the card's watch over the checks (`LinksShow.at`, copied by the assembly). */
  readonly shownAt: Signal<KnowledgeId | null>;
}

export function lateParts(): Late {
  return {
    shownAt: signal(null),
    show: () => false,
    press: () => undefined,
    windows: () => false,
    onSky: () => false,
    revealing: () => false,
    busy: () => false,
  };
}

/** The links show as the windows meet it: the ways it draws, and the show to end by «Назад». */
export interface ShowSide {
  readonly ways: ReadonlySignal<WaysShown | null>;
  readonly show: Pick<LinksShow, 'active' | 'end'>;
}
