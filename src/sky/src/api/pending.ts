// The question awaiting its answer, kept in the session's storage so that a reload does not lose it
// (spec F001, clarification 8). The rule of finding the answer lives in the game (`game/pending.ts`);
// this module only keeps the note. Storage may be missing or full (a private tab): then nothing is kept.

import type { PendingQuestion, PendingStore } from '../game/pending';

const KEY = 'atlas.pending-question';

/** The part of `Storage` that is used, so that tests need no browser. */
export type SessionStorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** The note as read back: anything that is not exactly a pending question is ignored. */
function parse(text: string | null): PendingQuestion | null {
  if (text === null) return null;
  try {
    const value: unknown = JSON.parse(text);
    if (typeof value !== 'object' || value === null) return null;
    const fields: Record<string, unknown> = Object.fromEntries(Object.entries(value));
    const kind = fields['kind'];
    const question = fields['text'];
    const since = fields['since'] ?? null;
    const known = kind === 'own' || kind === 'next';
    if (!known || typeof question !== 'string') return null;
    if (since !== null && typeof since !== 'number') return null;
    return { kind, text: question, since };
  } catch {
    return null;
  }
}

export function sessionPending(storage: SessionStorageLike): PendingStore {
  return {
    load: () => {
      try {
        return parse(storage.getItem(KEY));
      } catch {
        return null;
      }
    },
    save: (pending) => {
      try {
        storage.setItem(KEY, JSON.stringify(pending));
      } catch {
        // Not kept: a reload before the answer then loses the wait, nothing worse.
      }
    },
    clear: () => {
      try {
        storage.removeItem(KEY);
      } catch {
        // Nothing to remove from a storage that cannot be reached.
      }
    },
  };
}
