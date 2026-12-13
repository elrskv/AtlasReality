// The send awaiting its answer, kept in the session's storage so that a reload does not lose it (spec F001,
// clarification 18): its number, what was sent and when. The rule of finding the answer lives in the game
// (`game/pending.ts`); this module only keeps the note. Storage may be missing or full (a private tab): then
// nothing is kept. A note of the old kind (the text and a time) is not read.
//
// The key carries the note's version: a note an older page kept (`atlas.pending-question`, `….dry`) is not
// read, as whether it was sent dry cannot be told, and a send must never go again in another mode. Its
// answer, if any, is on the service; only the wait for it is lost.

import type { PendingQuestion, PendingStore, Sent } from '../game/pending';

const KEY = 'atlas.pending-question.v2';

/** The part of `Storage` that is used, so that tests need no browser. */
export type SessionStorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const record = (value: unknown): Record<string, unknown> | null =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value))
    : null;

const choice = (value: unknown): 1 | 2 | 3 | null =>
  value === 1 || value === 2 || value === 3 ? value : null;

function parseSent(value: unknown): Sent | null {
  const sent = record(value);
  if (sent === null) return null;
  const text = sent['text'];
  if (sent['kind'] === 'own') return typeof text === 'string' ? { kind: 'own', text } : null;
  const from = sent['from'];
  const n = choice(sent['n']);
  if (sent['kind'] !== 'next' || n === null) return null;
  return typeof from === 'number' && Number.isSafeInteger(from) && from >= 1
    ? { kind: 'next', from, n }
    : null;
}

/** The note as read back: anything that is not exactly a pending send is ignored. */
function parse(text: string | null): PendingQuestion | null {
  if (text === null) return null;
  try {
    const note = record(JSON.parse(text));
    if (note === null) return null;
    const number = note['number'];
    const sentAt = note['sentAt'];
    const sent = parseSent(note['sent']);
    if (typeof number !== 'string' || number === '' || sent === null) return null;
    return typeof sentAt === 'number' && Number.isFinite(sentAt) ? { number, sent, sentAt } : null;
  } catch {
    return null;
  }
}

/**
 * The note of the page; `dryRun`: a dry page keeps its note apart, so that a send made dry is never sent
 * again by the same tab opened without `?dry`, nor the other way round.
 */
export function sessionPending(storage: SessionStorageLike, dryRun = false): PendingStore {
  const key = dryRun ? `${KEY}.dry` : KEY;
  return {
    load: () => {
      try {
        return parse(storage.getItem(key));
      } catch {
        return null;
      }
    },
    save: (pending) => {
      try {
        storage.setItem(key, JSON.stringify(pending));
      } catch {
        // Not kept: a reload before the answer then loses the wait, nothing worse.
      }
    },
    clear: () => {
      try {
        storage.removeItem(key);
      } catch {
        // Nothing to remove from a storage that cannot be reached.
      }
    },
  };
}
