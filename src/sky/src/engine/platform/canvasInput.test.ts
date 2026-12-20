import { describe, expect, it, vi } from 'vitest';
import { GestureGate } from '../../game/input/inputGate';
import { Gestures, type Controls } from '../../game/input/input';
import { RevealGate } from '../../game/reveal/revealGate';
import { CanvasInput } from './canvasInput';

// There is no page in the tests: the few things of the DOM the key rule reads are stood in for.
const dom = vi.hoisted(() => {
  const listeners = new Map<string, (e: unknown) => void>();
  const onCanvas = new Map<string, (e: unknown) => void>();
  class Element {
    isContentEditable = false;
    closest(): null {
      return null;
    }
  }
  class Button extends Element {}
  class Field extends Element {}
  class Canvas extends Element {
    // The keys come through the window; what the canvas listens to is kept to be called by hand.
    addEventListener(type: string, fn: (e: unknown) => void): void {
      onCanvas.set(type, fn);
    }
  }
  Object.assign(globalThis, {
    window: {
      addEventListener: (type: string, fn: (e: unknown) => void) => {
        listeners.set(type, fn);
      },
    },
    document: { body: new Element() },
    HTMLElement: Element,
    HTMLCanvasElement: Canvas,
    HTMLButtonElement: Button,
    HTMLTextAreaElement: Field,
    HTMLInputElement: class extends Field {},
  });
  return { listeners, onCanvas, Button };
});

const controls: Controls = {
  hold: () => undefined,
  rotate: () => undefined,
  pan: () => undefined,
  dolly: () => undefined,
  tap: () => undefined,
  hover: () => undefined,
  unhover: () => undefined,
  openCard: () => undefined,
  mark: () => undefined,
  doubleTap: () => false,
  back: () => undefined,
};

/** The sky's input on a canvas that listens to nothing; the keys come through the stubbed window. */
function make() {
  const gate = new RevealGate();
  const gestures = new Gestures(controls, new GestureGate(gate, () => true));
  new CanvasInput(new HTMLCanvasElement(), gestures);
  const button = new dom.Button();
  const press = (code: string, repeat: boolean): boolean => {
    let prevented = false;
    dom.listeners.get('keydown')?.({
      code,
      repeat,
      target: button,
      defaultPrevented: false,
      ctrlKey: false,
      metaKey: false,
      altKey: false,
      preventDefault: () => {
        prevented = true;
      },
    });
    return prevented;
  };
  return { gate, press };
}

describe('CanvasInput: a key held into the end of the reveal', () => {
  it('stays the gate’s after `done`: the repeats do not reach a focused button', () => {
    const { gate, press } = make();
    gate.set('gather');
    expect(press('Enter', false)).toBe(true);
    gate.set('parting');
    gate.set('approach');
    gate.set('done');
    expect(press('Enter', true)).toBe(true);
    expect(press('Enter', true)).toBe(true);
  });

  it('leaves a button its own Enter when the key began after the reveal', () => {
    const { gate, press } = make();
    gate.set('done');
    expect(press('Enter', false)).toBe(false);
  });
});

describe('CanvasInput: a finger lifted off the sky (BUG-023)', () => {
  it('cancels the browser’s own click: a card a tap has just opened does not take it on its link', () => {
    make();
    let prevented = false;
    dom.onCanvas.get('touchend')?.({
      preventDefault: () => {
        prevented = true;
      },
    });
    expect(prevented).toBe(true);
  });
});
