// The words of the writing state machine (`cardWriting.ts`): what a writing is, what it says, what it needs.

import type { WritingKind } from './cardSearch';
import type { KnowledgeBook } from './knowledgeBook';
import type { KnowledgeId } from '../core/model';
import type { Clock, LoaderSink, OutcomeSink, PageSight, TabId, WritingNotes } from '../core/ports';

/** A writing as the window and the sky see it. */
export interface Writing {
  readonly kind: WritingKind;
  /** `writing`: waiting for the card; `failed`: ended with nothing, «Повторить» is offered. */
  readonly phase: 'writing' | 'failed';
  /** When it began, ms by the device's clock (for a foreign writing: when it was first seen). */
  readonly pressedAt: number;
  /** The service's median time of writing, seconds. */
  readonly p50: number;
  /** The sky has seen the service say the card is being written. */
  readonly seenWriting: boolean;
  /** A random mark of the press; whatever belongs to an older press is ignored. */
  readonly op: string;
  /** The text for a failed writing. */
  readonly error: string | null;
  /** «Повторить» is offered unless this is false: the same refusal would come again (404, 403 `dry-run-forbidden`). */
  readonly retry?: boolean;
}

/** The words the state machine itself has to say (from the locale). */
export interface WritingTexts {
  /** No link with the atlas (a trial page, or «Повторить» that did not go out). */
  readonly noLink: string;
  /** The card was being written and is not there. */
  readonly notWritten: string;
  /** The extension was being written and is not there. */
  readonly notExtended: string;
}

export interface CardWritingDeps {
  readonly book: KnowledgeBook;
  readonly clock: Clock;
  readonly sight: PageSight;
  readonly notes: WritingNotes;
  readonly loaders: LoaderSink;
  /** Where every end of a writing is told. */
  readonly outcomes: OutcomeSink;
  readonly texts: WritingTexts;
  /** The number of this tab, kept in the notes of its presses. */
  readonly tab: TabId;
  /** The page is a trial page (`?dry`): no notes are kept. */
  readonly dryPage: boolean;
  /** A card of `id` was written or found: the check of it is to be watched (`CardWatch.kick`). */
  readonly onSaved?: (id: KnowledgeId) => void;
  /** A random mark for a press; replaced in tests. */
  readonly random?: () => string;
}
