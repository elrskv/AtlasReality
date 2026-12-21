// Tab in the card with the line of messages over it (BUG-025).

import { describe, expect, it } from 'vitest';
import { tabCycle } from './tabCycle';

describe('tabCycle', () => {
  const items: readonly string[] = ['write', 'links', 'close', 'show'];

  it('walks the card, then the line: «Показать» is reached from the card', () => {
    expect(tabCycle(items, 'close', false)).toBe('show');
    expect(tabCycle(items, 'show', false)).toBe('write');
  });

  it('Shift+Tab walks back and wraps', () => {
    expect(tabCycle(items, 'write', true)).toBe('show');
    expect(tabCycle(items, 'show', true)).toBe('close');
  });

  it('from outside the items the focus comes to the first, or the last going back', () => {
    expect(tabCycle(items, null, false)).toBe('write');
    expect(tabCycle(items, 'window', true)).toBe('show');
  });

  it('nothing to focus: the browser steps', () => {
    expect(tabCycle([], null, false)).toBeNull();
  });
});
