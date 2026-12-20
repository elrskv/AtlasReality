import { describe, expect, it } from 'vitest';
import { burns, StarStore, type Star } from './stars';

const star = (id: number, position: Star['position'] = [id, 0, 0], visited = false): Star => ({
  id,
  name: `star ${String(id)}`,
  kind: null,
  largeArea: null,
  generality: 1,
  position,
  visited,
});

describe('StarStore threads without a batch', () => {
  it('13b: leaves out the threads of the batch named, and keeps the ones another batch shares', () => {
    const store = new StarStore();
    store.put('sky', { stars: [star(1), star(2), star(3)], threads: [{ from: 1, to: 3, family: null }] });
    store.put('ways', {
      stars: [],
      threads: [
        { from: 1, to: 2, family: 'cause' },
        { from: 1, to: 3, family: 'cause' },
      ],
    });
    expect(store.threads()).toHaveLength(2);
    expect(store.threads('ways')).toEqual([{ from: 1, to: 3, family: null }]);
    expect(store.threads('nothing')).toHaveLength(2);
  });
});

describe('StarStore', () => {
  it('shows the stars and threads of a batch and moves the revision', () => {
    const store = new StarStore();
    const before = store.revision.value;
    store.put('sky', { stars: [star(1), star(2)], threads: [{ from: 1, to: 2, family: null }] });
    expect(store.all().map((s) => s.id)).toEqual([1, 2]);
    expect(store.threads()).toEqual([{ from: 1, to: 2, family: null }]);
    expect(store.revision.value).toBeGreaterThan(before);
    expect(store.shows('sky', 2)).toBe(true);
    expect(store.shows('ways', 2)).toBe(false);
  });

  it('keeps a known star where it stands and burning once it burned', () => {
    const store = new StarStore();
    store.put('sky', { stars: [star(1, [5, 5, 5], true)], threads: [] });
    store.put('ways', { stars: [star(1, [9, 9, 9], false)], threads: [] });
    expect(store.get(1)).toMatchObject({ position: [5, 5, 5], visited: true });
  });

  it('keeps a loaded generality when the star comes again as a way with a stand-in (§143)', () => {
    const store = new StarStore();
    store.put('sky', { stars: [{ ...star(1), generality: 30 }], threads: [] });
    store.put('ways', { stars: [{ ...star(1), generality: 0, guessed: true }], threads: [] });
    expect(store.get(1)?.generality).toBe(30);
    expect(store.get(1)?.guessed).toBeUndefined();
  });

  it('keeps a loaded large area too when the star comes again as a way', () => {
    const store = new StarStore();
    store.put('sky', { stars: [{ ...star(1), largeArea: 'physics' }], threads: [] });
    store.put('ways', { stars: [{ ...star(1), largeArea: null, guessed: true }], threads: [] });
    expect(store.get(1)?.largeArea).toBe('physics');
  });

  it('takes the loaded generality when a way star is loaded later', () => {
    const store = new StarStore();
    store.put('ways', { stars: [{ ...star(1), generality: 0, guessed: true }], threads: [] });
    store.put('sky', { stars: [{ ...star(1), generality: 30 }], threads: [] });
    expect(store.get(1)?.generality).toBe(30);
    expect(store.get(1)?.guessed).toBeUndefined();
  });

  it('replaces a batch and forgets stars no batch shows', () => {
    const store = new StarStore();
    store.put('ways', { stars: [star(1), star(2)], threads: [] });
    store.put('ways', { stars: [star(3)], threads: [] });
    expect(store.all().map((s) => s.id)).toEqual([3]);
  });

  it('keeps a star shown by another batch when one batch goes', () => {
    const store = new StarStore();
    store.put('sky', { stars: [star(1)], threads: [] });
    store.put('ways', { stars: [star(1), star(2)], threads: [{ from: 1, to: 2, family: 'history' }] });
    store.remove('ways');
    expect(store.all().map((s) => s.id)).toEqual([1]);
    expect(store.threads()).toEqual([]);
  });

  it('ignores removing a batch it does not hold', () => {
    const store = new StarStore();
    const before = store.revision.value;
    store.remove('nothing');
    expect(store.revision.value).toBe(before);
  });

  it('draws a thread once even when two batches hold it, and drops threads to hidden stars', () => {
    const store = new StarStore();
    const thread = { from: 1, to: 2, family: null };
    store.put('a', { stars: [star(1), star(2)], threads: [thread, { from: 2, to: 9, family: null }] });
    store.put('b', { stars: [star(2)], threads: [thread] });
    expect(store.threads()).toEqual([thread]);
  });

  it('kindles a star once', () => {
    const store = new StarStore();
    store.put('sky', { stars: [star(1)], threads: [] });
    store.kindle(1);
    const after = store.revision.value;
    store.kindle(1);
    store.kindle(42);
    expect(store.get(1)?.visited).toBe(true);
    expect(store.revision.value).toBe(after);
  });

  it('marks a star kindled only by a first visit, and keeps the mark when its batch is put again', () => {
    const store = new StarStore();
    store.put('sky', { stars: [star(1), star(2)], threads: [] });
    store.kindle(1);
    store.kindle(2);
    store.answered(1, true);
    const after = store.revision.value;
    store.answered(1, true);
    store.answered(2, false);
    store.answered(42, true);
    expect(store.revision.value).toBe(after);
    expect(store.get(1)?.kindled).toBe(true);
    expect(store.get(2)?.kindled).toBeUndefined();
    store.put('sky', { stars: [star(1), star(2)], threads: [] });
    expect(store.get(1)?.kindled).toBe(true);
    expect(store.get(2)?.kindled).toBeUndefined();
  });

  it('keeps a star dim while the flight to it waits for its answer, through a re-put', () => {
    const store = new StarStore();
    store.put('sky', { stars: [star(1), star(2)], threads: [] });
    store.kindle(2);
    store.expectVisit(2);
    store.expectVisit(1);
    store.kindle(1);
    store.put('sky', { stars: [star(1), star(2)], threads: [] });
    const waiting = store.get(1);
    expect(waiting !== undefined && burns(waiting)).toBe(false);
    expect(store.get(2)?.awaiting).toBeUndefined();
    store.answered(1, false);
    const answered = store.get(1);
    expect(answered !== undefined && burns(answered)).toBe(true);
    expect(answered?.kindled).toBeUndefined();
  });

  describe('veil', () => {
    const veiledSky = (): StarStore => {
      const store = new StarStore();
      store.put('sky', {
        stars: [star(1), star(2), star(3)],
        threads: [
          { from: 1, to: 2, family: null },
          { from: 2, to: 3, family: null },
        ],
      });
      store.veil([2]);
      return store;
    };

    it('leaves a veiled star and its threads out of all() and threads(), but get() gives the star', () => {
      const store = veiledSky();
      expect(store.all().map((s) => s.id)).toEqual([1, 3]);
      expect(store.threads()).toEqual([]);
      expect(store.get(2)?.position).toEqual([2, 0, 0]);
      expect(store.isVeiled(2)).toBe(true);
      expect(store.isVeiled(1)).toBe(false);
      expect(store.shows('sky', 2)).toBe(true);
    });

    it('unveils a star: it and its threads show, it is marked emerged, the revision moves', () => {
      const store = veiledSky();
      const before = store.revision.value;
      store.unveil(2);
      expect(store.revision.value).toBeGreaterThan(before);
      expect(store.all().map((s) => s.id)).toEqual([1, 2, 3]);
      expect(store.threads()).toHaveLength(2);
      expect(store.get(2)?.emerged).toBe(true);
      expect(store.get(1)?.emerged).toBeUndefined();
      expect(store.isVeiled(2)).toBe(false);
    });

    it('moves the revision only when something changes', () => {
      const store = veiledSky();
      const before = store.revision.value;
      store.veil([2]);
      store.unveil(1);
      store.unveil(42);
      expect(store.revision.value).toBe(before);
    });

    it('veils a star the sky does not show yet, and keeps the veil when the star is put', () => {
      const store = new StarStore();
      store.veil([5]);
      store.put('sky', { stars: [star(5), star(6)], threads: [] });
      expect(store.all().map((s) => s.id)).toEqual([6]);
      store.unveil(5);
      expect(store.get(5)?.emerged).toBe(true);
    });

    it('keeps the veil and the emerged mark when a batch is put again', () => {
      const store = veiledSky();
      store.veil([3]);
      store.unveil(3);
      store.put('sky', { stars: [star(1), star(2), star(3)], threads: [] });
      expect(store.isVeiled(2)).toBe(true);
      expect(store.get(3)?.emerged).toBe(true);
      expect(store.all().map((s) => s.id)).toEqual([1, 3]);
    });

    it('unveiling a star no longer on the sky forgets the veil without a mark', () => {
      const store = new StarStore();
      store.veil([8]);
      store.unveil(8);
      store.put('sky', { stars: [star(8)], threads: [] });
      expect(store.get(8)?.emerged).toBeUndefined();
      expect(store.all()).toHaveLength(1);
    });
  });
});
