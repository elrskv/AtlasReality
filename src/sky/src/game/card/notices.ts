// The messages about the end of a writing (spec F002, clarification 15): one line at the bottom, kept 8 s or
// until the next message. «Карточка написана · Читать» is not said when that star's window is open: the card
// is in front of the eyes already. The messages of a flight (`Journey.notice`) share the line: whichever came
// last is shown (the assembly clears one when the other is raised).

import { signal, type ReadonlySignal } from '@preact/signals-core';
import type { KnowledgeId } from '../core/model';
import type { CardBuzz, Clock, NoticeSink, OutcomeSink } from '../core/ports';

/** How long a message stays, ms. */
export const NOTICE_MS = 8000;

/** The words of the messages (from the locale): `{name}` is replaced by the knowledge, `{text}` by the reason. */
export interface NoticeTexts {
  readonly written: string;
  readonly extended: string;
  readonly failed: string;
  readonly moreFailed: string;
}

/** What the line shows. */
export interface CardNotice {
  readonly id: KnowledgeId;
  readonly text: string;
  /** The message offers «Читать»: the card is ready and its window is not open. */
  readonly readable: boolean;
}

export interface NoticesDeps {
  readonly clock: Clock;
  /** The star whose card window is open, or `null`. */
  readonly opened: ReadonlySignal<KnowledgeId | null>;
  /** Open the window of a star, without flying. */
  readonly open: (id: KnowledgeId) => void;
  /** Two numbers are the same knowledge (a merge may make them differ). */
  readonly same: (a: KnowledgeId, b: KnowledgeId) => boolean;
  readonly texts: NoticeTexts;
  /** A message is about to be shown: the line is theirs now. */
  readonly beforeShow: () => void;
}

export class Notices implements NoticeSink {
  private readonly line = signal<CardNotice | null>(null);
  /** The number of the message on the line; a timer of an older one finds it changed and does nothing. */
  private serial = 0;

  /** The message now, or `null`. */
  readonly current: ReadonlySignal<CardNotice | null> = this.line;

  constructor(private readonly deps: NoticesDeps) {}

  written(id: KnowledgeId, name: string): void {
    this.ready(id, this.fill(this.deps.texts.written, name, ''));
  }

  extended(id: KnowledgeId, name: string): void {
    this.ready(id, this.fill(this.deps.texts.extended, name, ''));
  }

  failed(id: KnowledgeId, name: string, text: string): void {
    this.show({ id, text: this.fill(this.deps.texts.failed, name, text), readable: false });
  }

  moreFailed(id: KnowledgeId, name: string, text: string): void {
    this.show({ id, text: this.fill(this.deps.texts.moreFailed, name, text), readable: false });
  }

  /** «Повторить»: a failure of that knowledge leaves the line (the card may come with its window open). */
  retried(id: KnowledgeId): void {
    const notice = this.line.peek();
    if (notice !== null && !notice.readable && this.deps.same(notice.id, id)) this.dismiss();
  }

  /** «Читать»: the window of the star opens and the message goes. */
  read(): void {
    const notice = this.line.peek();
    if (notice?.readable !== true) return;
    this.dismiss();
    this.deps.open(notice.id);
  }

  /** The line is touched, or another message took its place. */
  dismiss(): void {
    this.serial += 1;
    this.line.value = null;
  }

  private ready(id: KnowledgeId, text: string): void {
    const open = this.deps.opened.peek();
    if (open !== null && this.deps.same(open, id)) return;
    this.show({ id, text, readable: true });
  }

  private show(notice: CardNotice): void {
    this.deps.beforeShow();
    this.serial += 1;
    const mine = this.serial;
    this.line.value = notice;
    void this.deps.clock.wait(NOTICE_MS).then(() => {
      if (this.serial === mine) this.line.value = null;
    });
  }

  /** The ends of writings told as before plan F002 1.2: the buzz on a ready card, then the message. */
  static sink(notices: NoticeSink, buzz: CardBuzz): OutcomeSink {
    return {
      settled: ({ id, kind, result, name, reason }) => {
        if (result === 'ready') {
          buzz.buzz();
          if (kind === 'card') notices.written(id, name);
          else notices.extended(id, name);
        } else if (kind === 'card') notices.failed(id, name, reason);
        else notices.moreFailed(id, name, reason);
      },
      retried: (id) => {
        notices.retried(id);
      },
    };
  }

  private fill(template: string, name: string, text: string): string {
    // No name known (a writing resumed from a note, never read): the quoted name goes, not an empty «».
    const named =
      name === '' ? template.replace(/\s*«\{name\}»/u, '') : template.replace('{name}', () => name);
    // No reason: the message ends at the name, not «…не дописана: карточка не дописана».
    return text === '' ? named.replace(/:\s*\{text\}/u, '') : named.replace('{text}', () => text);
  }
}
