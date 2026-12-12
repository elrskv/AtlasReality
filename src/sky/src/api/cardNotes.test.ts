import { describe, expect, it } from 'vitest';
import type { WritingNote } from '../game/ports';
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
    expect([...storage.items.keys()]).toEqual(['atlas.card-writing.v1.5']);
    expect(notes.load()).toEqual([note(5, 'a')]);
    notes.save(note(5, 'b', { kind: 'more' }));
    expect(notes.load()).toEqual([note(5, 'b', { kind: 'more' })]);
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
    storage.items.set('atlas.card-writing.v1.1', 'not json');
    storage.items.set('atlas.card-writing.v1.2', JSON.stringify({ kind: 'card', pressedAt: 'x' }));
    storage.items.set('atlas.card-writing.v1.3', JSON.stringify({ ...note(3, 'a'), kind: 'other' }));
    storage.items.set('atlas.card-writing.v1.x', JSON.stringify(note(4, 'a')));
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
