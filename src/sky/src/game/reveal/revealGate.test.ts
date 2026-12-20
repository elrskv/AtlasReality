import { describe, expect, it } from 'vitest';
import type { RevealPhase } from './answerReveal';
import { RevealGate, type InputKind } from './revealGate';

const KINDS: readonly InputKind[] = [
  'tap',
  'key-skip',
  'key-other',
  'drag',
  'pinch',
  'wheel',
  'button',
  'card',
];

const gateAt = (phase: RevealPhase): RevealGate => {
  const gate = new RevealGate();
  gate.set(phase);
  return gate;
};

describe('RevealGate.input', () => {
  it('passes everything outside the reveal', () => {
    for (const phase of ['idle', 'waiting', 'held', 'done', 'dispersing'] as const) {
      for (const kind of KINDS) expect(gateAt(phase).input(kind)).toBe('pass');
    }
  });

  it('in gather and parting, only a tap and a skip key skip; the rest is absorbed', () => {
    for (const phase of ['gather', 'parting'] as const) {
      for (const kind of KINDS) {
        const skips = kind === 'tap' || kind === 'key-skip';
        expect(gateAt(phase).input(kind)).toBe(skips ? 'skip' : 'block');
      }
    }
  });

  it('in approach, everything is absorbed', () => {
    for (const kind of KINDS) expect(gateAt('approach').input(kind)).toBe('block');
  });
});

describe('RevealGate.stale', () => {
  it('drops a delayed click taken before the reveal was entered or left', () => {
    const gate = gateAt('held');
    const token = gate.phaseChanged;
    expect(gate.stale(token)).toBe(false);
    gate.set('gather');
    expect(gate.stale(token)).toBe(true);
    expect(gate.stale(gate.phaseChanged)).toBe(false);
    const inside = gate.phaseChanged;
    gate.set('approach');
    gate.set('done');
    expect(gate.stale(inside)).toBe(true);
  });

  it('does not drop a click in waiting when the phase becomes held', () => {
    const gate = gateAt('waiting');
    const token = gate.phaseChanged;
    gate.set('held');
    gate.set('idle');
    expect(gate.stale(token)).toBe(false);
  });

  it('does not drop a click across gather, parting and approach, which are all one blocking stretch', () => {
    const gate = gateAt('gather');
    const token = gate.phaseChanged;
    gate.set('parting');
    gate.set('approach');
    expect(gate.stale(token)).toBe(false);
  });

  it('does not move when the same phase is set again', () => {
    const gate = gateAt('gather');
    const token = gate.phaseChanged;
    gate.set('gather');
    expect(gate.stale(token)).toBe(false);
  });

  it('shows the phase through the signal', () => {
    const gate = new RevealGate();
    expect(gate.phase.value).toBe('idle');
    gate.set('approach');
    expect(gate.phase.value).toBe('approach');
  });
});

describe('RevealGate.begin and end', () => {
  it('a skip acts at once, in gather and across gather to parting', () => {
    const gate = gateAt('gather');
    const token = gate.phaseChanged;
    expect(gate.begin('tap')).toBe('skip');
    gate.set('parting');
    expect(gate.stale(token)).toBe(false);
    expect(gate.end('tap')).toBe('block');
  });

  it('a held key repeating into done stays absorbed until it is released', () => {
    const gate = gateAt('gather');
    expect(gate.begin('key-other')).toBe('block');
    gate.set('parting');
    gate.set('approach');
    gate.set('done');
    expect(gate.begin('key-other')).toBe('block');
    expect(gate.begin('key-other')).toBe('block');
    expect(gate.end('key-other')).toBe('block');
    expect(gate.begin('key-other')).toBe('pass');
    expect(gate.end('key-other')).toBe('pass');
  });

  it('latches a key by its code: another key of the same kind is its own press', () => {
    const gate = gateAt('gather');
    expect(gate.begin('key-other', 'KeyW')).toBe('block');
    gate.set('parting');
    gate.set('approach');
    gate.set('done');
    expect(gate.begin('key-other', 'KeyA')).toBe('pass');
    expect(gate.end('key-other', 'KeyA')).toBe('pass');
    expect(gate.begin('key-other', 'KeyW')).toBe('block');
    expect(gate.end('key-other', 'KeyW')).toBe('block');
    expect(gate.end('key-other', 'KeyW')).toBe('pass');
  });

  it('lets every key go at once', () => {
    const gate = gateAt('gather');
    gate.begin('key-other', 'KeyW');
    gate.begin('key-skip', 'Space');
    gate.releaseKeys();
    gate.set('done');
    expect(gate.end('key-other', 'KeyW')).toBe('pass');
    expect(gate.end('key-skip', 'Space')).toBe('pass');
  });

  it('a repeat of the skip key skips once only', () => {
    const gate = gateAt('parting');
    expect(gate.begin('key-skip')).toBe('skip');
    expect(gate.begin('key-skip')).toBe('block');
    gate.end('key-skip');
    expect(gate.begin('key-skip')).toBe('skip');
  });

  it('a press in approach released in done is absorbed', () => {
    const gate = gateAt('approach');
    expect(gate.begin('tap')).toBe('block');
    gate.set('done');
    expect(gate.end('tap')).toBe('block');
    expect(gate.begin('tap')).toBe('pass');
  });

  it('an input begun outside the reveal passes and is not latched', () => {
    const gate = gateAt('held');
    expect(gate.begin('drag')).toBe('pass');
    gate.set('gather');
    expect(gate.end('drag')).toBe('pass');
  });

  it('the latch is per kind', () => {
    const gate = gateAt('approach');
    gate.begin('wheel');
    gate.set('done');
    expect(gate.begin('drag')).toBe('pass');
    expect(gate.end('wheel')).toBe('block');
  });
});
