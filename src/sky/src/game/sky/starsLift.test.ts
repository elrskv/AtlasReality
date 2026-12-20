import { describe, expect, it } from 'vitest';
import { StarStore, type Star } from './stars';

const star = (id: number): Star => ({
  id,
  name: `star ${String(id)}`,
  kind: null,
  largeArea: null,
  generality: 1,
  position: [id, 0, 0],
  visited: false,
});

function veiledSky(): StarStore {
  const store = new StarStore();
  store.veil([2, 3]);
  store.put('sky', {
    stars: [star(1), star(2), star(3)],
    threads: [
      { from: 1, to: 2, family: null },
      { from: 2, to: 3, family: null },
    ],
  });
  return store;
}

describe('StarStore.lift and settle (plan item 10)', () => {
  it('lifts the veil once: one change of the revision for all the stars, marked emerged', () => {
    const store = veiledSky();
    const before = store.revision.value;
    store.lift([2, 3], true);
    expect(store.revision.value).toBe(before + 1);
    expect(store.all().map((s) => s.id)).toEqual([1, 2, 3]);
    expect(store.threads()).toHaveLength(2);
    expect(store.get(2)?.emerged).toBe(true);
    expect(store.isVeiled(2)).toBe(false);
  });

  it('conceals the lifted stars from labels and picks until the fog has passed each; no revision between', () => {
    const store = veiledSky();
    store.lift([2, 3], true);
    expect(store.isConcealed(2)).toBe(true);
    const lifted = store.revision.value;
    store.settle(2);
    expect(store.isConcealed(2)).toBe(false);
    expect(store.isConcealed(3)).toBe(true);
    expect(store.revision.value).toBe(lifted);
    store.settle(3);
    expect(store.revision.value).toBe(lifted + 1);
  });

  it('moves the concealment signal at each star the fog passes, so the labels follow it in time', () => {
    const store = veiledSky();
    store.lift([2, 3], true);
    const lifted = store.concealment.value;
    store.settle(2);
    expect(store.concealment.value).toBe(lifted + 1);
    store.settle(2);
    expect(store.concealment.value).toBe(lifted + 1);
    store.settle(3);
    expect(store.concealment.value).toBe(lifted + 2);
  });

  it('tells a star the sky does not show yet (veiled, or lifted and not passed) from one it shows', () => {
    const store = veiledSky();
    expect(store.isHidden(2)).toBe(true);
    store.lift([2, 3], true);
    expect(store.isHidden(2)).toBe(true);
    store.settle(2);
    expect(store.isHidden(2)).toBe(false);
    expect(store.isHidden(1)).toBe(false);
  });

  it('conceals nothing when not asked to, and ignores a star that is not concealed', () => {
    const store = veiledSky();
    store.lift([2, 3], false);
    const lifted = store.revision.value;
    store.settle(2);
    store.settle(42);
    expect(store.isConcealed(2)).toBe(false);
    expect(store.revision.value).toBe(lifted);
  });

  it('lists the veiled stars', () => {
    const store = veiledSky();
    expect(store.veiledIds()).toEqual([2, 3]);
    store.lift([2], false);
    expect(store.veiledIds()).toEqual([3]);
  });
});
