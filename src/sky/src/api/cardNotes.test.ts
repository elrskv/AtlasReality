import { describe, expect, it } from 'vitest';
import type { WritingNote } from '../game/core/ports';
import { localCardNotes, NOTE_LIFE_MS, type LocalStorageLike } from './cardNotes';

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

/** The device's clock in these tests: well within a day of every press. */
const NOW = 5000;
const local = (storage: LocalStorageLike, now = NOW) => localCardNotes(storage, () => now);
const PREFIX = 'atlas.card-writing.v2.';

const note = (id: number, op: string, overrides: Partial<WritingNote> = {}): WritingNote => ({
  id,
  kind: 'card',
  tab: 'tab1',
  outcome: null,
  pressedAt: 1000,
  seenWriting: false,
  op,
  ...overrides,
});

describe('localCardNotes', () => {
  it('saves a note under its own key and loads it back', () => {
    const storage = memory();
    const notes = local(storage);
    notes.save(note(5, 'a'));
    expect([...storage.items.keys()]).toEqual([`${PREFIX}5.a`]);
    expect(notes.load()).toEqual([note(5, 'a')]);
    const newer = note(5, 'b', { kind: 'more', pressedAt: 2000 });
    notes.save(newer);
    expect(notes.load()).toEqual([newer]);
    expect([...storage.items.keys()]).toEqual([`${PREFIX}5.b`]);
  });

  it('keeps the tab, the kind «links» and the outcome', () => {
    const notes = local(memory());
    const links = note(5, 'a', { kind: 'links', tab: 'other', outcome: { result: 'forgotten', at: 3000 } });
    notes.save(links);
    expect(notes.load()).toEqual([links]);
  });

  it('settles the outcome into the note of the same press without erasing it', () => {
    const notes = local(memory());
    notes.save(note(5, 'a'));
    notes.settle(note(5, 'other'), { result: 'ready', at: 3000 });
    expect(notes.load()).toEqual([note(5, 'a')]);
    notes.settle(note(5, 'a'), { result: 'ready', at: 3000 });
    expect(notes.load()).toEqual([note(5, 'a', { outcome: { result: 'ready', at: 3000 } })]);
    notes.remove(5, 'a');
    notes.settle(note(5, 'a'), { result: 'failed', at: 4000 });
    expect(notes.load()).toEqual([]);
  });

  it('erases the notes older than a day, whoever reads them', () => {
    const storage = memory();
    local(storage).save(note(5, 'a'));
    local(storage).save(note(6, 'b', { pressedAt: 2000 }));
    expect(local(storage, 1000 + NOTE_LIFE_MS).load()).toEqual([note(6, 'b', { pressedAt: 2000 })]);
    expect([...storage.items.keys()]).toEqual([`${PREFIX}6.b`]);
  });

  it('erases a key of version 2 that holds no note, and keeps the live notes when erasing fails', () => {
    const storage = memory();
    storage.items.set(`${PREFIX}1.a`, 'not json');
    expect(local(storage).load()).toEqual([]);
    expect(storage.items.size).toBe(0);
    local(storage).save(note(5, 'a'));
    storage.items.set(`${PREFIX}2.a`, 'not json');
    const stubborn: LocalStorageLike = {
      ...storage,
      key: (index) => storage.key(index),
      get length() {
        return storage.length;
      },
      removeItem: () => {
        throw new Error('denied');
      },
    };
    expect(local(stubborn).load()).toEqual([note(5, 'a')]);
  });

  it('loads no note older than a day even when erasing it fails', () => {
    const storage = memory();
    local(storage).save(note(5, 'a'));
    local(storage).save(note(6, 'b', { pressedAt: 2000 }));
    const stubborn: LocalStorageLike = {
      ...storage,
      key: (index) => storage.key(index),
      get length() {
        return storage.length;
      },
      removeItem: () => {
        throw new Error('denied');
      },
    };
    expect(local(stubborn, 1000 + NOTE_LIFE_MS).load()).toEqual([note(6, 'b', { pressedAt: 2000 })]);
  });

  it('a late update of another tab neither erases a settled outcome nor forgets a writing seen', () => {
    const storage = memory();
    local(storage).save(note(5, 'a'));
    // Tab B settles the note; tab A, which resumed it before, then sees the writing late.
    local(storage).settle(note(5, 'a', { seenWriting: true }), { result: 'ready', at: 3000 });
    local(storage).update(note(5, 'a', { seenWriting: false }));
    expect(local(storage).load()).toEqual([
      note(5, 'a', { seenWriting: true, outcome: { result: 'ready', at: 3000 } }),
    ]);
  });

  it('the first outcome settled stays, and a resend of the same press starts its wait afresh', () => {
    const storage = memory();
    local(storage).save(note(5, 'a', { seenWriting: true }));
    // The resend after a 409 restarts the press: a new moment, the other writing not yet seen.
    local(storage).update(note(5, 'a', { seenWriting: false, pressedAt: 2000 }));
    expect(local(storage).load()).toEqual([note(5, 'a', { pressedAt: 2000 })]);
    local(storage).settle(note(5, 'a', { pressedAt: 2000 }), { result: 'ready', at: 3000 });
    local(storage).settle(note(5, 'a', { pressedAt: 2000 }), { result: 'forgotten', at: 4000 });
    expect(local(storage).load()).toEqual([
      note(5, 'a', { pressedAt: 2000, outcome: { result: 'ready', at: 3000 } }),
    ]);
  });

  it('a resend after another tab settled the old press starts clean, and the old press writes over it no more', () => {
    const storage = memory();
    local(storage).save(note(5, 'a'));
    local(storage).settle(note(5, 'a'), { result: 'forgotten', at: 1500 });
    local(storage).update(note(5, 'a', { pressedAt: 2000 }));
    expect(local(storage).load()).toEqual([note(5, 'a', { pressedAt: 2000 })]);
    // Tab B still holds the first press.
    local(storage).settle(note(5, 'a', { seenWriting: true }), { result: 'ready', at: 2500 });
    local(storage).update(note(5, 'a', { seenWriting: true }));
    expect(local(storage).load()).toEqual([note(5, 'a', { pressedAt: 2000 })]);
  });

  it('keeps the wait for the other operation within a press; the resend drops it', () => {
    const storage = memory();
    local(storage).save(note(5, 'a'));
    local(storage).update(note(5, 'a', { busy: true }));
    expect(local(storage).load()).toEqual([note(5, 'a', { busy: true })]);
    // A tab that read the press before the wait judges it by the search table: its sign and outcome are refused.
    local(storage).update(note(5, 'a', { seenWriting: true }));
    local(storage).settle(note(5, 'a'), { result: 'forgotten', at: 1500 });
    expect(local(storage).load()).toEqual([note(5, 'a', { busy: true })]);
    local(storage).settle(note(5, 'a', { busy: true }), { result: 'ready', at: 1600 });
    expect(local(storage).load()).toEqual([
      note(5, 'a', { busy: true, outcome: { result: 'ready', at: 1600 } }),
    ]);
    local(storage).update(note(5, 'a', { pressedAt: 2000 }));
    expect(local(storage).load()).toEqual([note(5, 'a', { pressedAt: 2000 })]);
  });

  it('entering the wait drops what another tab settled or saw in the search phase just before', () => {
    const storage = memory();
    local(storage).save(note(5, 'a'));
    local(storage).settle(note(5, 'a', { seenWriting: true }), { result: 'forgotten', at: 1500 });
    local(storage).update(note(5, 'a', { busy: true }));
    expect(local(storage).load()).toEqual([note(5, 'a', { busy: true })]);
  });

  it('erases the keys of version 1 on the first read', () => {
    const storage = memory();
    storage.items.set('atlas.card-writing.v1.5.a', JSON.stringify({ ...note(5, 'a'), tab: undefined }));
    storage.items.set('atlas.pending-question', 'kept');
    expect(local(storage).load()).toEqual([]);
    expect([...storage.items.keys()]).toEqual(['atlas.pending-question']);
  });

  it('loads the newest press of a knowledge, whatever the order of the keys', () => {
    const storage = memory();
    const notes = local(storage);
    const older = note(5, 'old', { pressedAt: 500 });
    const newer = note(5, 'new', { pressedAt: 900 });
    storage.items.set(`${PREFIX}5.new`, JSON.stringify(newer));
    storage.items.set(`${PREFIX}5.old`, JSON.stringify(older));
    expect(notes.load()).toEqual([newer]);
  });

  it('keeps the newer note of another tab when this tab updates or removes its own late', () => {
    const storage = memory();
    const tabA = local(storage);
    const tabB = local(storage);
    const own = note(5, 'a');
    tabA.save(own);
    // Tab B presses between tab A's read of its note and A's update.
    const newer = note(5, 'b', { kind: 'more', pressedAt: 2000, tab: 'tab2' });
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
    const notes = local(memory());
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
    const notes = local(memory());
    notes.update(note(5, 'a'));
    expect(notes.load()).toEqual([]);
  });

  it('keeps the notes of two stars apart', () => {
    const notes = local(memory());
    notes.save(note(5, 'a'));
    notes.save(note(9, 'b', { kind: 'more' }));
    notes.remove(5, 'a');
    expect(notes.load()).toEqual([note(9, 'b', { kind: 'more' })]);
  });

  it('skips a value of the wrong shape and keys that are not its own', () => {
    const storage = memory();
    const notes = local(storage);
    storage.items.set(`${PREFIX}1.a`, 'not json');
    storage.items.set(`${PREFIX}2.a`, JSON.stringify({ kind: 'card', pressedAt: 'x' }));
    storage.items.set(`${PREFIX}3.a`, JSON.stringify({ ...note(3, 'a'), kind: 'other' }));
    storage.items.set(`${PREFIX}4.a`, JSON.stringify({ ...note(4, 'a'), tab: 4 }));
    storage.items.set(`${PREFIX}5.a`, JSON.stringify({ ...note(5, 'a'), outcome: { result: 'won', at: 1 } }));
    storage.items.set(`${PREFIX}6.a`, JSON.stringify({ ...note(6, 'a'), outcome: { result: 'ready' } }));
    storage.items.set(`${PREFIX}8.a`, JSON.stringify(note(8, 'other')));
    storage.items.set(`${PREFIX}8`, JSON.stringify(note(8, 'a')));
    storage.items.set(`${PREFIX}x.a`, JSON.stringify(note(4, 'a')));
    storage.items.set(PREFIX, JSON.stringify(note(0, 'a')));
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
    const notes = local(broken);
    expect(() => {
      notes.save(note(5, 'a'));
      notes.update(note(5, 'a'));
      notes.settle(note(5, 'a'), { result: 'ready', at: 1 });
      notes.remove(5, 'a');
    }).not.toThrow();
    expect(notes.load()).toEqual([]);
  });
});
