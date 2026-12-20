import { describe, expect, it } from 'vitest';
import { skyTakesKey, type KeyTarget } from './keyTarget';

describe('skyTakesKey', () => {
  it('gives the sky every key when nothing else has the focus', () => {
    expect(skyTakesKey({ kind: 'sky', inWindow: false }, 'Escape')).toBe(true);
    expect(skyTakesKey({ kind: 'sky', inWindow: false }, 'KeyW')).toBe(true);
  });

  it('leaves a button of the sky its own keys and gives the sky the rest', () => {
    const button: KeyTarget = { kind: 'button', inWindow: false };
    expect(skyTakesKey(button, 'Enter')).toBe(false);
    expect(skyTakesKey(button, 'Space')).toBe(false);
    expect(skyTakesKey(button, 'KeyW')).toBe(true);
    expect(skyTakesKey(button, 'Escape')).toBe(true);
  });

  it('gives the sky nothing from a field, a window or a button of the question field', () => {
    expect(skyTakesKey({ kind: 'field', inWindow: false }, 'KeyW')).toBe(false);
    expect(skyTakesKey({ kind: 'button', inWindow: true }, 'Escape')).toBe(false);
    expect(skyTakesKey({ kind: 'other', inWindow: false }, 'KeyW')).toBe(false);
  });
});
