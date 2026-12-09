// Checking the service's JSON at the border. A response is `unknown` until a decoder has checked its
// shape; a wrong shape is an error with a path, never a silent cast (frontend standard, section 4).

export class DecodeError extends Error {
  constructor(
    readonly path: string,
    expected: string,
  ) {
    super(`${path}: expected ${expected}`);
    this.name = 'DecodeError';
  }
}

/**
 * Checks a JSON value and turns it into `T`. `Wire` is the JSON value the decoder accepts, as the service's
 * description types it; it is never set at run time and only lets the compiler compare a decoder with the
 * field of the schema it reads (`Fields.get`). A decoder written as a bare function accepts any field.
 */
export type Decoder<T, Wire = T> = ((value: unknown, path: string) => T) & { readonly wire?: Wire };

export const str: Decoder<string> = (value, path) => {
  if (typeof value !== 'string') throw new DecodeError(path, 'a string');
  return value;
};

export const num: Decoder<number> = (value, path) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new DecodeError(path, 'a number');
  return value;
};

export const int: Decoder<number> = (value, path) => {
  const n = num(value, path);
  if (!Number.isSafeInteger(n)) throw new DecodeError(path, 'a safe integer');
  return n;
};

/** A number of a record: a whole number from 1 up. */
export const id: Decoder<number> = (value, path) => {
  const n = int(value, path);
  if (n < 1) throw new DecodeError(path, 'an id (1 or more)');
  return n;
};

/** A count: a whole number from 0 up. */
export const count: Decoder<number> = (value, path) => {
  const n = int(value, path);
  if (n < 0) throw new DecodeError(path, 'a count (0 or more)');
  return n;
};

export const bool: Decoder<boolean> = (value, path) => {
  if (typeof value !== 'boolean') throw new DecodeError(path, 'a boolean');
  return value;
};

/** ISO 8601 date-time with a zone (`Z` or an offset): without one, `Date.parse` would guess local time. */
const ISO_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

/** An ISO 8601 date-time string with a zone, as milliseconds since the epoch. */
export const instant: Decoder<number, string> = (value, path) => {
  const text = str(value, path);
  const ms = ISO_INSTANT.test(text) ? Date.parse(text) : NaN;
  if (Number.isNaN(ms)) throw new DecodeError(path, 'a date-time with a zone');
  return ms;
};

/** `null` or a value. A missing field is an error, not `null`: a renamed field must not pass unnoticed. */
export const nullable =
  <T, W>(inner: Decoder<T, W>): Decoder<T | null, W | null> =>
  (value, path) =>
    value === null ? null : inner(value, path);

export const array =
  <T, W>(item: Decoder<T, W>): Decoder<readonly T[], W[]> =>
  (value, path) => {
    if (!Array.isArray(value)) throw new DecodeError(path, 'an array');
    return value.map((entry: unknown, i) => item(entry, `${path}[${String(i)}]`));
  };

/** Exactly three values, or none. */
export const noneOrThree =
  <T, W>(item: Decoder<T, W>): Decoder<readonly [] | readonly [T, T, T], W[]> =>
  (value, path) => {
    if (Array.isArray(value) && value.length === 0) return [];
    if (!Array.isArray(value) || value.length !== 3) throw new DecodeError(path, 'an array of none or three');
    const at = (i: number): T => item(value[i], `${path}[${String(i)}]`);
    return [at(0), at(1), at(2)];
  };

const warnedCodes = new Set<string>();

/**
 * One of a set of codes the service may grow: an unknown code becomes `null` with one warning per code,
 * so one new kind of knowledge cannot make the whole sky unreadable.
 */
export const known =
  <T extends string>(allowed: readonly T[]): Decoder<T | null, T> =>
  (value, path) => {
    const text = str(value, path);
    const found = allowed.find((option) => option === text);
    if (found !== undefined) return found;
    if (!warnedCodes.has(text)) {
      warnedCodes.add(text);
      console.warn(`Unknown code «${text}» at ${path}; drawn as unknown.`);
    }
    return null;
  };

/** One of a fixed set of strings. */
export const oneOf =
  <T extends string>(allowed: readonly T[]): Decoder<T> =>
  (value, path) => {
    const found = allowed.find((option) => option === value);
    if (found === undefined) throw new DecodeError(path, `one of ${allowed.join(', ')}`);
    return found;
  };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * The fields of a JSON object, read one by one with their decoders. Extra fields are ignored.
 * `Wire` is the object's schema from the service's description: a field it does not have does not compile.
 */
export class Fields<Wire> {
  constructor(
    private readonly value: Record<string, unknown>,
    private readonly path: string,
  ) {}

  /** Field `key` of the schema; the decoder must accept what the schema says the field holds. */
  get<K extends keyof Wire & string, T>(key: K, decoder: Decoder<T, Wire[K]>): T {
    return decoder(this.value[key], `${this.path}.${key}`);
  }
}

export const fields = <Wire>(value: unknown, path: string): Fields<Wire> => {
  if (!isRecord(value)) throw new DecodeError(path, 'an object');
  return new Fields<Wire>(value, path);
};
