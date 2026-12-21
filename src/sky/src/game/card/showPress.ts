// The press that begins a links show from outside the sky (spec F002 1.2, clarifications 23 and 24): «Показать» of
// a message, the show of an outcome, «Связи» of a window. An open window is shut first — the card's, the question
// field, the answer's — so that no show runs behind one. A show the sky cannot give because its star is gone (the
// author paged or flew on while the links were sought) is not lost in silence: the message's «Показать» opens the
// star's window instead, and an outcome becomes a message (`Outcomes`). No ways left — the message just goes; an
// answer waiting for its transfer comes first — nothing.

import type { KnowledgeId } from '../core/model';

/** A window the show shuts: whether it is open, and how to shut it. */
export interface ShutWindow {
  readonly open: () => boolean;
  readonly close: () => void;
}

export interface ShowPressDeps {
  readonly windows: readonly ShutWindow[];
  /** Begin the show (`LinksShow.begin`): `false` when it was refused. */
  readonly begin: (id: KnowledgeId) => boolean;
  /** The sky shows the star of `id` now. */
  readonly onSky: (id: KnowledgeId) => boolean;
  /** The knowledge of `id`, as the book holds it now, has ways. */
  readonly hasWays: (id: KnowledgeId) => boolean;
  /** An answer waits for its transfer or reveals itself. */
  readonly answering: () => boolean;
  /** Open the window of a star, without flying. */
  readonly open: (id: KnowledgeId) => void;
}

export class ShowPress {
  constructor(private readonly deps: ShowPressDeps) {}

  /** Shut the open windows, then begin the show of `id`; `false` when the show was refused. */
  show(id: KnowledgeId): boolean {
    for (const window of this.deps.windows) if (window.open()) window.close();
    return this.deps.begin(id);
  }

  /** «Показать» of a message: the show, else the star's window when the sky no longer shows the star. */
  press(id: KnowledgeId): void {
    const { deps } = this;
    // A star gone from the sky with no ways left has nothing to show: the message just goes, as for one on it.
    if (this.show(id) || deps.answering() || deps.onSky(id) || !deps.hasWays(id)) return;
    deps.open(id);
  }
}
