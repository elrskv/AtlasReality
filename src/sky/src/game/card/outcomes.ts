// The one place that decides what the author sees at the end of a writing (spec F002, clarifications 22 and 24;
// plan F002 1.2, decision 1). The window of that star is open — nothing: its text changes in place. This tab
// pressed and the author is free — the window opens, or the show of the links begins. Otherwise — a message
// with its button. A hidden tab decides when it is shown again. Every ready end buzzes.

import type { ReadonlySignal } from '@preact/signals-core';
import type { AuthorState } from './authorState';
import { untilVisible } from './cardSearchWait';
import type { Notices } from './notices';
import type { KnowledgeId } from '../core/model';
import type { CardBuzz, OutcomeSink, PageSight, WritingEnd } from '../core/ports';

export interface OutcomesDeps {
  readonly author: Pick<AuthorState, 'free'>;
  /** The star whose card window is open, or `null`. */
  readonly opened: ReadonlySignal<KnowledgeId | null>;
  /** Two numbers are the same knowledge (a merge may make them differ). */
  readonly same: (a: KnowledgeId, b: KnowledgeId) => boolean;
  readonly sight: PageSight;
  readonly buzz: CardBuzz;
  readonly notices: Pick<Notices, 'say' | 'retried'>;
  /** Open the window of a star, without flying. */
  readonly open: (id: KnowledgeId) => void;
  /** Begin the show of the links of a star. */
  readonly show: (id: KnowledgeId) => void;
}

export class Outcomes implements OutcomeSink {
  constructor(private readonly deps: OutcomesDeps) {}

  settled(end: WritingEnd): void {
    if (this.deps.sight.visible()) this.decide(end);
    else
      void untilVisible(this.deps.sight).then(() => {
        this.decide(end);
      });
  }

  retried(id: KnowledgeId): void {
    this.deps.notices.retried(id);
  }

  private decide(end: WritingEnd): void {
    const { deps } = this;
    if (end.result === 'ready') deps.buzz.buzz();
    const open = deps.opened.peek();
    // The open window of the star shows the end itself; trial links to new knowledge change nothing there.
    if (open !== null && deps.same(open, end.id) && end.onlyNew !== true) return;
    // Trial links that lead only to new knowledge have nothing to show: a message, never the show.
    if (!end.own || !deps.author.free() || end.onlyNew === true) {
      deps.notices.say(end);
    } else if (end.kind === 'links' && end.result === 'ready') {
      deps.show(end.id);
    } else {
      deps.open(end.id);
    }
  }
}
