// What the browser remembers of a press of «Написать карточку», «Ещё» or «Связи», to find the answer after a
// reload (spec F002, plan 1.2 «Данные»): one `localStorage` key per PRESS, `<prefix><id>.<op>`, so that two tabs
// never touch each other's note by a check followed by a write on one shared key. Version 2 keeps the tab that
// pressed and the outcome another tab learnt (`settle`), which does not erase the note. `load` gives, for each
// knowledge, the newest press; it erases notes older than a day and every key of version 1. Storage may be
// missing or full (a private tab): then there is silently no note, as in `pending.ts`.

import type { WritingNote, WritingNotes, WritingOutcome } from '../game/core/ports';

const PREFIX = 'atlas.card-writing.v2.';
const OLD_PREFIX = 'atlas.card-writing.v1.';

/** A note older than this is erased by whichever tab reads it, ms. */
export const NOTE_LIFE_MS = 24 * 60 * 60 * 1000;

/** The part of `Storage` that is used, so that tests need no browser. */
export type LocalStorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;

function outcomeOf(value: unknown): WritingOutcome | null | undefined {
  if (value === null) return null;
  if (typeof value !== 'object') return undefined;
  const { result, at }: Record<string, unknown> = Object.fromEntries(Object.entries(value));
  const known = result === 'ready' || result === 'failed' || result === 'forgotten';
  return known && typeof at === 'number' && Number.isFinite(at) ? { result, at } : undefined;
}

/** The note as stored under `key`: anything that is not exactly a note of that press is ignored. */
function parse(key: string, text: string | null): WritingNote | null {
  const match = /^(\d+)\.(.+)$/.exec(key.slice(PREFIX.length));
  const id = Number(match?.[1]);
  if (text === null || match === null || !Number.isSafeInteger(id)) return null;
  try {
    const value: unknown = JSON.parse(text);
    if (typeof value !== 'object' || value === null) return null;
    const fields: Record<string, unknown> = Object.fromEntries(Object.entries(value));
    const { kind, tab, pressedAt, seenWriting, op, busy } = fields;
    const outcome = outcomeOf(fields['outcome']);
    if (kind !== 'card' && kind !== 'more' && kind !== 'links') return null;
    if (typeof tab !== 'string' || outcome === undefined) return null;
    if (typeof pressedAt !== 'number' || !Number.isFinite(pressedAt)) return null;
    if (typeof seenWriting !== 'boolean' || typeof op !== 'string' || op !== match[2]) return null;
    const note: WritingNote = { id, kind, tab, outcome, pressedAt, seenWriting, op };
    return busy === true ? { ...note, busy } : note;
  } catch {
    return null;
  }
}

const keyOf = (id: number, op: string): string => `${PREFIX}${String(id)}.${op}`;

const valueOf = (note: WritingNote): string => {
  const { kind, tab, outcome, pressedAt, seenWriting, op, busy } = note;
  const waits = busy === true ? { busy } : {};
  return JSON.stringify({ kind, tab, outcome, pressedAt, seenWriting, op, ...waits });
};

const keysOf = (storage: LocalStorageLike): string[] =>
  Array.from({ length: storage.length }, (_, i) => storage.key(i)).filter((key) => key !== null);

/** Every note of the store, each under its own key. */
const notesOf = (storage: LocalStorageLike): { key: string; note: WritingNote }[] =>
  keysOf(storage).flatMap((key) => {
    const note = key.startsWith(PREFIX) ? parse(key, storage.getItem(key)) : null;
    return note === null ? [] : [{ key, note }];
  });

/** Runs `action`; a storage that cannot be reached holds no note, and that is no failure. */
function quietly(action: () => void): void {
  try {
    action();
  } catch {
    // Not kept: a reload before the card is found then loses the wait, nothing worse.
  }
}

/**
 * Rewrites the note of the same press, if it is still there. Another tab may have written it since this one read
 * it: the first outcome stored stays (a settled note is dead for every tab), and a writing once seen stays seen
 * — unless the press was restarted (a resend after a 409 gives a new `pressedAt` and a fresh wait).
 */
function rewrite(storage: LocalStorageLike, note: WritingNote): void {
  quietly(() => {
    const key = keyOf(note.id, note.op);
    const text = storage.getItem(key);
    if (text === null) return;
    const stored = parse(key, text);
    // `pressedAt` is the generation of the press: a writer that holds an older one writes nothing.
    if (stored !== null && stored.pressedAt > note.pressedAt) return;
    const same = stored?.pressedAt === note.pressedAt;
    // A writer that read the press before it began to wait for the other operation judges it by the search
    // table, which the wait suspends: its outcome and its sign are not this press's.
    if (same && stored.busy === true && note.busy !== true) return;
    // Entering the wait is a new phase of the press: what the search phase settled or saw is not carried over.
    const entering = same && note.busy === true && stored.busy !== true;
    const merged: WritingNote =
      same && !entering
        ? {
            ...note,
            outcome: stored.outcome ?? note.outcome,
            seenWriting: note.seenWriting || stored.seenWriting,
          }
        : note;
    storage.setItem(key, valueOf(merged));
  });
}

/** Erases the keys of version 1, the notes older than a day and the keys of version 2 that hold no note. */
function tidy(storage: LocalStorageLike, now: number): void {
  for (const key of keysOf(storage)) {
    const note = key.startsWith(PREFIX) ? parse(key, storage.getItem(key)) : null;
    const old = key.startsWith(OLD_PREFIX);
    const broken = key.startsWith(PREFIX) && note === null;
    const stale = note !== null && now - note.pressedAt >= NOTE_LIFE_MS;
    if (!old && !broken && !stale) continue;
    quietly(() => {
      storage.removeItem(key);
    });
  }
}

/** @param now the device's clock, ms: a note older than a day is erased */
export function localCardNotes(storage: LocalStorageLike, now: () => number): WritingNotes {
  const all = (): { key: string; note: WritingNote }[] => notesOf(storage);
  return {
    load: () => {
      try {
        const at = now();
        quietly(() => {
          tidy(storage, at);
        });
        const newest = new Map<number, WritingNote>();
        for (const { note } of all()) {
          // A note the storage would not let `tidy` erase is still past its life.
          if (at - note.pressedAt >= NOTE_LIFE_MS) continue;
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
      // A new press replaces the older ones of the same knowledge (1.2.1); `load` takes the newest anyway.
      quietly(() => {
        for (const { key, note: other } of all()) {
          if (other.id === note.id && other.pressedAt < note.pressedAt) storage.removeItem(key);
        }
      });
    },
    update: (note) => {
      rewrite(storage, note);
    },
    remove: (id, op) => {
      quietly(() => {
        storage.removeItem(keyOf(id, op));
      });
    },
    settle: (note, outcome) => {
      rewrite(storage, { ...note, outcome });
    },
  };
}
