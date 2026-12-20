import { describe, expect, it } from 'vitest';
import type { FogReading } from '../../game/reveal/fogReading';
import { exposeAtlasFog } from './debugFog';

const reading: FogReading = {
  state: 'none',
  centre: [0, 0, 0],
  radius: 0,
  density: 0,
  share: 0,
  veiled: [],
  phase: 'idle',
  question: null,
};

describe('exposeAtlasFog', () => {
  it('puts atlasFog on the page only with ?debug', () => {
    const read = (): FogReading => reading;
    const quiet: Record<string, unknown> = {};
    expect(exposeAtlasFog(read, '?meter', quiet)).toBeNull();
    expect(quiet).not.toHaveProperty('atlasFog');
    const loud: Record<string, unknown> = {};
    expect(exposeAtlasFog(read, '?debug', loud)).toBe(read);
    expect(loud['atlasFog']).toBe(read);
  });
});
