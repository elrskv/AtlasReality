import { describe, expect, it } from 'vitest';
import { uuidV4 } from './submission';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('uuidV4', () => {
  it('sets the version and the variant over any bytes', () => {
    expect(uuidV4(new Uint8Array(16).fill(0))).toBe('00000000-0000-4000-8000-000000000000');
    expect(uuidV4(new Uint8Array(16).fill(255))).toBe('ffffffff-ffff-4fff-bfff-ffffffffffff');
  });

  it('keeps the rest of the bytes, in order', () => {
    const bytes = Uint8Array.from({ length: 16 }, (_, i) => i * 16 + i);
    expect(uuidV4(bytes)).toBe('00112233-4455-4677-8899-aabbccddeeff');
  });

  it('gives a UUID of the usual form for every byte pattern, without changing the bytes', () => {
    for (let fill = 0; fill < 256; fill += 17) {
      const bytes = new Uint8Array(16).fill(fill);
      expect(uuidV4(bytes)).toMatch(UUID_V4);
      expect(bytes.every((byte) => byte === fill)).toBe(true);
    }
  });

  it('refuses a count of bytes other than 16', () => {
    expect(() => uuidV4(new Uint8Array(15))).toThrow(RangeError);
    expect(() => uuidV4(new Uint8Array(17))).toThrow(RangeError);
  });
});
