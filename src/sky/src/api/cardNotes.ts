// What the browser remembers of a press of «Написать карточку» or «Ещё», to find the card after a reload
// (spec F002, plan «Данные»): one `localStorage` key per knowledge, so that two tabs writing different
// cards never overwrite each other's note. A note is changed or erased only by the press that wrote it (`op`).
// Storage may be missing or full (a private tab): then there is silently no note, as in `pending.ts`.

import type { WritingNote, WritingNotes } from '../game/ports';

const PREFIX = 'atlas.card-writing.v1.';

/** The part of `Storage` that is used, so that tests need no browser. */
export type LocalStorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;

/** The note as stored under `key`: anything that is not exactly a note of that knowledge is ignored. */
function parse(key: string, text: string | null): WritingNote | null {
  const suffix = key.slice(PREFIX.length);
  const id = Number(suffix);
  if (text === null || !/^\d+$/.test(suffix) || !Number.isSafeInteger(id)) return null;
  try {
    const value: unknown = JSON.parse(text);
    if (typeof value !== 'object' || value === null) return null;
    const fields: Record<string, unknown> = Object.fromEntries(Object.entries(value));
    const { kind, pressedAt, seenWriting, op } = fields;
    if (kind !== 'card' && kind !== 'more') return null;
    if (typeof pressedAt !== 'number' || !Number.isFinite(pressedAt)) return null;
    if (typeof seenWriting !== 'boolean' || typeof op !== 'string') return null;
    return { id, kind, pressedAt, seenWriting, op };
  } catch {
    return null;
  }
}

const keyOf = (id: number): string => `${PREFIX}${String(id)}`;

const valueOf = (note: WritingNote): string =>
  JSON.stringify({ kind: note.kind, pressedAt: note.pressedAt, seenWriting: note.seenWriting, op: note.op });

export function localCardNotes(storage: LocalStorageLike): WritingNotes {
  const read = (id: number): WritingNote | null => parse(keyOf(id), storage.getItem(keyOf(id)));
  const write = (note: WritingNote): void => {
    storage.setItem(keyOf(note.id), valueOf(note));
  };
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
        const keys = Array.from({ length: storage.length }, (_, i) => storage.key(i));
        return keys.flatMap((key) => {
          const note = key?.startsWith(PREFIX) === true ? parse(key, storage.getItem(key)) : null;
          return note === null ? [] : [note];
        });
      } catch {
        return [];
      }
    },
    save: (note) => {
      quietly(() => {
        write(note);
      });
    },
    update: (note) => {
      quietly(() => {
        if (read(note.id)?.op === note.op) write(note);
      });
    },
    remove: (id, op) => {
      quietly(() => {
        if (read(id)?.op === op) storage.removeItem(keyOf(id));
      });
    },
  };
}
