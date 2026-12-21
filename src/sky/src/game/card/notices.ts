// The messages about the end of a writing (spec F002, clarifications 15, 22, 24): one line at the bottom, kept
// 8 s or until the next message, each with its button: «Читать», «Открыть» or «Показать». Whether to speak at
// all is decided by `Outcomes`; this only words and keeps the line. During a flight or a reveal (`blocked`) the
// button does not act and the 8 s stand still. The messages of a flight (`Journey.notice`) share the line:
// whichever came last is shown (the assembly clears one when the other is raised).

import { signal, type ReadonlySignal } from '@preact/signals-core';
import type { KnowledgeId } from '../core/model';
import type { Clock, WritingEnd } from '../core/ports';

/** How long a message stays while the author is not blocked, ms. */
export const NOTICE_MS = 8000;

/** The words of the messages (from the locale): `{name}` is replaced by the knowledge, `{text}` by the reason. */
export interface NoticeTexts {
  readonly written: string;
  readonly extended: string;
  readonly failed: string;
  readonly moreFailed: string;
  readonly linksFound: string;
  readonly linksFailed: string;
  /** A trial answer of links: every way leads to new knowledge, which the sky does not have. */
  readonly linksOnlyNew: string;
}

/** The words of each kind of writing: when it is ready, when it failed. */
const WORDS: Readonly<Record<WritingEnd['kind'], readonly [keyof NoticeTexts, keyof NoticeTexts]>> = {
  card: ['written', 'failed'],
  more: ['extended', 'moreFailed'],
  links: ['linksFound', 'linksFailed'],
};

/** The button of a message: open the window to read, open it on a failure, show the links. */
export type NoticeAction = 'read' | 'open' | 'show';

/** What the line shows. */
export interface CardNotice {
  readonly id: KnowledgeId;
  readonly text: string;
  readonly action: NoticeAction;
}

export interface NoticesDeps {
  readonly clock: Clock;
  /** A flight or a reveal goes on (`AuthorState.blocked`). */
  readonly blocked: ReadonlySignal<boolean>;
  /** Open the window of a star, without flying. */
  readonly open: (id: KnowledgeId) => void;
  /** Show the links of a star (it closes an open window itself). */
  readonly show: (id: KnowledgeId) => void;
  /** Two numbers are the same knowledge (a merge may make them differ). */
  readonly same: (a: KnowledgeId, b: KnowledgeId) => boolean;
  readonly texts: NoticeTexts;
  /** A message is about to be shown: the line is theirs now. */
  readonly beforeShow: () => void;
}

export class Notices {
  private readonly line = signal<CardNotice | null>(null);
  /** The number of the message and of its count; a timer of an older one finds it changed and does nothing. */
  private serial = 0;
  /** What is left of the 8 s, ms, and when the count last went on (`null` while it stands). */
  private left = NOTICE_MS;
  private since: number | null = null;

  /** The message now, or `null`. */
  readonly current: ReadonlySignal<CardNotice | null> = this.line;

  constructor(private readonly deps: NoticesDeps) {
    // The page lives as long as the line: nothing to stop.
    deps.blocked.subscribe(() => {
      this.count();
    });
  }

  /** The end of a writing, worded with its button. */
  say(end: WritingEnd): void {
    const ready = end.result === 'ready';
    if (end.onlyNew === true) {
      this.show({ id: end.id, text: this.fill(this.deps.texts.linksOnlyNew, end.name, ''), action: 'open' });
      return;
    }
    const template = this.deps.texts[WORDS[end.kind][ready ? 0 : 1]];
    const action: NoticeAction = !ready ? 'open' : end.kind === 'links' ? 'show' : 'read';
    this.show({ id: end.id, text: this.fill(template, end.name, ready ? '' : end.reason), action });
  }

  /** «Повторить»: a failure of that knowledge leaves the line (the card may come with its window open). */
  retried(id: KnowledgeId): void {
    const notice = this.line.peek();
    if (notice?.action === 'open' && this.deps.same(notice.id, id)) this.dismiss();
  }

  /** The button of the message: does nothing while blocked; else the message goes and its deed is done. */
  act(): void {
    const notice = this.line.peek();
    if (notice === null || this.deps.blocked.peek()) return;
    this.dismiss();
    if (notice.action === 'show') this.deps.show(notice.id);
    else this.deps.open(notice.id);
  }

  /** The line is touched, or another message took its place. */
  dismiss(): void {
    this.serial += 1;
    this.line.value = null;
  }

  private show(notice: CardNotice): void {
    this.deps.beforeShow();
    this.line.value = notice;
    this.left = NOTICE_MS;
    this.since = null;
    this.count();
  }

  /** Runs the count while not blocked, stops it while blocked, keeping what is left. */
  private count(): void {
    if (this.line.peek() === null) return;
    this.serial += 1;
    const now = this.deps.clock.now();
    if (this.deps.blocked.peek()) {
      if (this.since !== null) this.left -= now - this.since;
      this.since = null;
      return;
    }
    this.since = now;
    const mine = this.serial;
    void this.deps.clock.wait(this.left).then(() => {
      if (this.serial === mine) this.line.value = null;
    });
  }

  private fill(template: string, name: string, text: string): string {
    // No name known (a writing resumed from a note, never read): the quoted name goes, not an empty «».
    const named =
      name === '' ? template.replace(/\s*«\{name\}»/u, '') : template.replace('{name}', () => name);
    // No reason: the message ends at the name, not «…не дописана: карточка не дописана».
    return text === '' ? named.replace(/:\s*\{text\}/u, '') : named.replace('{text}', () => text);
  }
}
