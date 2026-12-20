// What the browser remembers of a press of «Написать карточку» or «Ещё», to find the card after a reload
// (spec F002, plan «Данные»): one `localStorage` key per PRESS, `<prefix><id>.<op>`, so that two tabs never
// touch each other's note: a tab writes, changes and erases only its own key, and a check followed by a
// write on one shared key (which another tab could slip into) does not exist. `load` gives, for each
// knowledge, the newest press. Storage may be missing or full (a private tab): then there is silently no
// note, as in `pending.ts`.

import type { WritingNote, WritingNotes } from '../game/core/ports';

const PREFIX = 'atlas.card-writing.v1.';

/** The part of `Storage` that is used, so that tests need no browser. */
export type LocalStorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;

/** The note as stored under `key`: anything that is not exactly a note of that press is ignored. */
function parse(key: string, text: string | null): WritingNote | null {
  const match = /^(\d+)\.(.+)$/.exec(key.slice(PREFIX.length));
  const id = Number(match?.[1]);
  if (text === null || match === null || !Number.isSafeInteger(id)) return null;
  try {
    const value: unknown = JSON.parse(text);
    if (typeof value !== 'object' || value === null) return null;
    const fields: Record<string, unknown> = Object.fromEntries(Object.entries(value));
    const { kind, pressedAt, seenWriting, op } = fields;
    if (kind !== 'card' && kind !== 'more') return null;
    if (typeof pressedAt !== 'number' || !Number.isFinite(pressedAt)) return null;
    if (typeof seenWriting !== 'boolean' || typeof op !== 'string' || op !== match[2]) return null;
    // The tab and the outcome are kept by version 2 of the note (plan F002 1.2, task T20); until then none.
    return { id, kind, tab: '', outcome: null, pressedAt, seenWriting, op };
  } catch {
    return null;
  }
}

const keyOf = (id: number, op: string): string => `${PREFIX}${String(id)}.${op}`;

const valueOf = (note: WritingNote): string =>
  JSON.stringify({ kind: note.kind, pressedAt: note.pressedAt, seenWriting: note.seenWriting, op: note.op });

export function localCardNotes(storage: LocalStorageLike): WritingNotes {
  /** Every note of the store, each under its own key. */
  const all = (): { key: string; note: WritingNote }[] =>
    Array.from({ length: storage.length }, (_, i) => storage.key(i)).flatMap((key) => {
      const note = key?.startsWith(PREFIX) === true ? parse(key, storage.getItem(key)) : null;
      return key === null || note === null ? [] : [{ key, note }];
    });
  /** Runs `action`; a storage that cannot be reached holds no note, and that is no failure. */
  const quietly = (action: () => void): void => {
    try {
      action();
    } catch {
      // Not kept: a reload before the card is found then loses the wait, nothing worse.
    }
  };
  return {
    load: () => {
      try {
        const newest = new Map<number, WritingNote>();
        for (const { note } of all()) {
          const seen = newest.get(note.id);
          if (seen === undefined || note.pressedAt > seen.pressedAt) newest.set(note.id, note);
        }
        return [...newest.values()];
      } catch {
        return [];
      }
    },
    save: (note) => {
      quietly(() => {
        storage.setItem(keyOf(note.id, note.op), valueOf(note));
      });
      // Tidy: the notes of older presses of the same knowledge are of no use now. Never needed for
      // correctness, as `load` takes the newest anyway.
      quietly(() => {
        for (const { key, note: other } of all()) {
          if (other.id === note.id && other.pressedAt < note.pressedAt) storage.removeItem(key);
        }
      });
    },
    update: (note) => {
      quietly(() => {
        const key = keyOf(note.id, note.op);
        if (storage.getItem(key) !== null) storage.setItem(key, valueOf(note));
      });
    },
    remove: (id, op) => {
      quietly(() => {
        storage.removeItem(keyOf(id, op));
      });
    },
    // The outcome is kept by version 2 of the note (plan F002 1.2, task T20); until then it is not written.
    settle: () => undefined,
  };
}
