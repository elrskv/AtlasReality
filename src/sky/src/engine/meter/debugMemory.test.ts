import { describe, expect, it } from 'vitest';
import { exposeMemory } from './debugMemory';

const renderer = { info: { memory: { geometries: 3, textures: 5 } } };

describe('the memory counts for the leak check (criterion 9)', () => {
  it('are read from the page with ?debug, as a copy taken now', () => {
    const page: Record<string, unknown> = {};
    const read = exposeMemory(renderer, '?dry&debug', page);
    expect(page['atlasMemory']).toBe(read);
    expect(read?.()).toEqual({ geometries: 3, textures: 5 });
  });

  it('are not there without ?debug', () => {
    const page: Record<string, unknown> = {};
    expect(exposeMemory(renderer, '?dry', page)).toBeNull();
    expect(page['atlasMemory']).toBeUndefined();
  });
});
