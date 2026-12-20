import { describe, expect, it } from 'vitest';
import { LitMemory, sameSet } from './litSet';

describe('sameSet', () => {
  it('compares by members, not by object', () => {
    expect(sameSet(new Set([1, 2]), new Set([2, 1]))).toBe(true);
    expect(sameSet(new Set([1, 2]), new Set([1, 3]))).toBe(false);
    expect(sameSet(new Set([1]), new Set([1, 2]))).toBe(false);
    expect(sameSet(new Set(), new Set())).toBe(true);
  });
});

describe('LitMemory (the gate of the stars rewrite)', () => {
  it('says no change for nothing lit at the start', () => {
    expect(new LitMemory().changed(new Set())).toBe(false);
  });

  it('says no change for the same set, however often it is asked', () => {
    const memory = new LitMemory();
    const lit = new Set([1, 2]);
    expect(memory.changed(lit)).toBe(true);
    expect(memory.changed(lit)).toBe(false);
    expect(memory.changed(lit)).toBe(false);
  });

  it('says no change for an equal new set, and then keeps that one', () => {
    const memory = new LitMemory();
    memory.changed(new Set([1, 2]));
    const equal = new Set([2, 1]);
    expect(memory.changed(equal)).toBe(false);
    expect(memory.remembered).toBe(equal);
  });

  it('says change for different members', () => {
    const memory = new LitMemory();
    memory.changed(new Set([1, 2]));
    expect(memory.changed(new Set([1, 3]))).toBe(true);
    expect(memory.changed(new Set())).toBe(true);
  });

  it('forgets what it had: nothing is lit again', () => {
    const memory = new LitMemory();
    memory.changed(new Set([1]));
    memory.forget();
    expect(memory.changed(new Set([1]))).toBe(true);
    memory.forget();
    expect(memory.changed(new Set())).toBe(false);
  });
});
