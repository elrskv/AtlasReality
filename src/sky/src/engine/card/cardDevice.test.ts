import { afterEach, describe, expect, it, vi } from 'vitest';
import { browserCardBuzz, browserFieldFocus, browserPageSight } from './cardDevice';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('browserCardBuzz', () => {
  it('vibrates for 40 ms where the browser can', () => {
    const vibrate = vi.fn();
    vi.stubGlobal('navigator', { vibrate });
    browserCardBuzz.buzz();
    expect(vibrate).toHaveBeenCalledWith(40);
  });

  it('is silent where the browser cannot', () => {
    vi.stubGlobal('navigator', {});
    expect(() => {
      browserCardBuzz.buzz();
    }).not.toThrow();
  });
});

describe('browserFieldFocus', () => {
  it.each([
    [null, false],
    [{ tagName: 'BODY' }, false],
    [{ tagName: 'BUTTON' }, false],
    [{ tagName: 'INPUT', type: 'button' }, false],
    [{ tagName: 'INPUT', type: 'text' }, true],
    [{ tagName: 'INPUT' }, true],
    [{ tagName: 'TEXTAREA' }, true],
    [{ tagName: 'DIV', isContentEditable: true }, true],
  ])('reads %j as typing: %s', (activeElement, typing) => {
    vi.stubGlobal('document', { activeElement });
    expect(browserFieldFocus.inField()).toBe(typing);
  });
});

describe('browserPageSight', () => {
  it('follows the visibility of the document and stops listening', () => {
    const listeners = new Set<() => void>();
    const document = {
      visibilityState: 'hidden',
      addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
      removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
    };
    vi.stubGlobal('document', document);
    expect(browserPageSight.visible()).toBe(false);
    document.visibilityState = 'visible';
    expect(browserPageSight.visible()).toBe(true);
    let calls = 0;
    const stop = browserPageSight.onChange(() => {
      calls += 1;
    });
    for (const listener of listeners) listener();
    stop();
    expect(calls).toBe(1);
    expect(listeners.size).toBe(0);
  });
});
