// The presses of the card window in one place (spec F002, clarifications 22–24; plan F002 1.2): each shuts the
// window first, before the service is asked, then hands the press on. «Связи» shows the ways a star has; a star
// without a card and ways asks the AI for them, unless any writing of it goes on (assistant's choice 11).

import type { CardWriting } from './cardWriting';
import type { KnowledgeId, KnowledgeView } from '../core/model';

export interface CardActionsDeps {
  /** Shut the card window. */
  readonly close: () => void;
  /** The knowledge as the book holds it now. */
  readonly view: (id: KnowledgeId) => KnowledgeView | undefined;
  readonly writing: Pick<CardWriting, 'write' | 'more' | 'retry' | 'writingInput'>;
  /** Ask the AI for links (`CardWriting.links`). */
  readonly propose: (id: KnowledgeId) => Promise<void>;
  /** Begin the show of the links of a star (`LinksShow.begin`). */
  readonly show: (id: KnowledgeId) => void;
}

export class CardActions {
  constructor(private readonly deps: CardActionsDeps) {}

  /** «Написать карточку». */
  write(id: KnowledgeId): Promise<void> {
    this.deps.close();
    return this.deps.writing.write(id);
  }

  /** «Ещё». */
  more(id: KnowledgeId): Promise<void> {
    this.deps.close();
    return this.deps.writing.more(id);
  }

  /** «Повторить». */
  retry(id: KnowledgeId): Promise<void> {
    this.deps.close();
    return this.deps.writing.retry(id);
  }

  /** «Связи». */
  links(id: KnowledgeId): Promise<void> {
    const { deps } = this;
    deps.close();
    const view = deps.view(id);
    if (view === undefined) return Promise.resolve();
    if (view.ways.length > 0) {
      deps.show(id);
      return Promise.resolve();
    }
    // Any writing, this tab's or another's that the service tells of, keeps the AI out (choice 11).
    const busy = view.cardWriting || view.linksWriting || deps.writing.writingInput(id).phase === 'writing';
    return view.card === null && view.linksAsk && !busy ? deps.propose(id) : Promise.resolve();
  }
}
