import { describe, expect, it } from 'vitest';
import type { WritingNote } from '../game/core/ports';
import { localCardNotes, type LocalStorageLike } from './cardNotes';

const memory = (): LocalStorageLike & { readonly items: Map<string, string> } => {
  const items = new Map<string, string>();
  return {
    items,
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => {
      items.set(key, value);
    },
    removeItem: (key) => {
      items.delete(key);
    },
    key: (index) => [...items.keys()][index] ?? null,
    get length() {
      return items.size;
    },
  };
};

const note = (id: number, op: string, overrides: Partial<WritingNote> = {}): WritingNote => ({
  id,
  kind: 'card',
  tab: '',
  outcome: null,
  pressedAt: 1000,
  seenWriting: false,
  op,
  ...overrides,
});

describe('localCardNotes', () => {
  it('saves a note under its own key and loads it back', () => {
    const storage = memory();
    const notes = localCardNotes(storage);
    notes.save(note(5, 'a'));
    expect([...storage.items.keys()]).toEqual(['atlas.card-writing.v1.5.a']);
    expect(notes.load()).toEqual([note(5, 'a')]);
    const newer = note(5, 'b', { kind: 'more', pressedAt: 2000 });
    notes.save(newer);
    expect(notes.load()).toEqual([newer]);
    expect([...storage.items.keys()]).toEqual(['atlas.card-writing.v1.5.b']);
  });

  it('loads the newest press of a knowledge, whatever the order of the keys', () => {
    const storage = memory();
    const notes = localCardNotes(storage);
    const older = note(5, 'old', { pressedAt: 500 });
    const newer = note(5, 'new', { pressedAt: 900 });
    storage.items.set('atlas.card-writing.v1.5.new', JSON.stringify(newer));
    storage.items.set('atlas.card-writing.v1.5.old', JSON.stringify(older));
    expect(notes.load()).toEqual([newer]);
  });

  it('keeps the newer note of another tab when this tab updates or removes its own late', () => {
    const storage = memory();
    const tabA = localCardNotes(storage);
    const tabB = localCardNotes(storage);
    const own = note(5, 'a');
    tabA.save(own);
    // Tab B presses between tab A's read of its note and A's update.
    const newer = note(5, 'b', { kind: 'more', pressedAt: 2000 });
    tabB.save(newer);
    tabA.update({ ...own, seenWriting: true });
    expect(tabA.load()).toEqual([newer]);
    tabA.remove(5, 'a');
    expect(tabA.load()).toEqual([newer]);
    // A late save of the older press does not take the newer one away either.
    tabA.save(own);
    expect(tabA.load()).toEqual([newer]);
  });

  it('updates and removes only the note of the same press', () => {
    const notes = localCardNotes(memory());
    notes.save(note(5, 'a'));
    notes.update(note(5, 'other', { seenWriting: true }));
    expect(notes.load()).toEqual([note(5, 'a')]);
    notes.update(note(5, 'a', { seenWriting: true }));
    expect(notes.load()).toEqual([note(5, 'a', { seenWriting: true })]);
    notes.remove(5, 'other');
    expect(notes.load()).toHaveLength(1);
    notes.remove(5, 'a');
    expect(notes.load()).toEqual([]);
  });

  it('does not create a note by an update', () => {
    const notes = localCardNotes(memory());
    notes.update(note(5, 'a'));
    expect(notes.load()).toEqual([]);
  });

  it('keeps the notes of two stars apart', () => {
    const notes = localCardNotes(memory());
    notes.save(note(5, 'a'));
    notes.save(note(9, 'b', { kind: 'more' }));
    notes.remove(5, 'a');
    expect(notes.load()).toEqual([note(9, 'b', { kind: 'more' })]);
  });

  it('skips a value of the wrong shape and keys that are not its own', () => {
    const storage = memory();
    const notes = localCardNotes(storage);
    storage.items.set('atlas.card-writing.v1.1.a', 'not json');
    storage.items.set('atlas.card-writing.v1.2.a', JSON.stringify({ kind: 'card', pressedAt: 'x' }));
    storage.items.set('atlas.card-writing.v1.3.a', JSON.stringify({ ...note(3, 'a'), kind: 'other' }));
    storage.items.set('atlas.card-writing.v1.8.a', JSON.stringify(note(8, 'other')));
    storage.items.set('atlas.card-writing.v1.8', JSON.stringify(note(8, 'a')));
    storage.items.set('atlas.card-writing.v1.x.a', JSON.stringify(note(4, 'a')));
    storage.items.set('atlas.card-writing.v1.', JSON.stringify(note(0, 'a')));
    storage.items.set('atlas.pending-question', JSON.stringify(note(6, 'a')));
    notes.save(note(7, 'a'));
    expect(notes.load()).toEqual([note(7, 'a')]);
  });

  it('holds no note, and throws nothing, when the storage fails', () => {
    const broken: LocalStorageLike = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('full');
      },
      removeItem: () => {
        throw new Error('denied');
      },
      key: () => {
        throw new Error('denied');
      },
      length: 1,
    };
    const notes = localCardNotes(broken);
    expect(() => {
      notes.save(note(5, 'a'));
      notes.update(note(5, 'a'));
      notes.remove(5, 'a');
    }).not.toThrow();
    expect(notes.load()).toEqual([]);
  });
});
