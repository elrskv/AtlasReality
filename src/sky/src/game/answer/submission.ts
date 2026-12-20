// The number of a submission (spec F001, clarification 18): a UUID version 4 made of 16 random bytes the
// device gives. `crypto.randomUUID` is not used: the browser has none on a page over plain http, and the
// phone opens the sky over http at home.

const BYTES = 16;
/** Where the version and the variant sit in the 16 bytes (RFC 4122, section 4.4). */
const VERSION_AT = 6;
const VARIANT_AT = 8;

const hex = (byte: number): string => byte.toString(16).padStart(2, '0');

/** A UUID version 4 in its usual form from 16 random bytes; the bytes are not changed. */
export function uuidV4(bytes: Uint8Array): string {
  if (bytes.length !== BYTES)
    throw new RangeError(`A UUID takes ${String(BYTES)} bytes, got ${String(bytes.length)}`);
  const made = Uint8Array.from(bytes);
  made[VERSION_AT] = ((made[VERSION_AT] ?? 0) & 0x0f) | 0x40;
  made[VARIANT_AT] = ((made[VARIANT_AT] ?? 0) & 0x3f) | 0x80;
  const text = Array.from(made, hex).join('');
  return [text.slice(0, 8), text.slice(8, 12), text.slice(12, 16), text.slice(16, 20), text.slice(20)].join(
    '-',
  );
}
