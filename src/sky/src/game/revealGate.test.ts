import { describe, expect, it } from 'vitest';
import { RevealGate, type InputKind, type RevealPhase } from './revealGate';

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
    for (const phase of ['idle', 'waiting', 'held', 'done'] as const) {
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
  it('drops a delayed click taken before a phase change', () => {
    const gate = gateAt('held');
    const token = gate.phaseChanged;
    expect(gate.stale(token)).toBe(false);
    gate.set('gather');
    expect(gate.stale(token)).toBe(true);
    expect(gate.stale(gate.phaseChanged)).toBe(false);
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
