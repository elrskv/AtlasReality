import { describe, expect, it } from 'vitest';
import { unconfirmed } from './flightNotice';
import type { Failure } from '../core/result';

const service = (message: string, detail?: string): Failure => ({
  kind: 'service',
  message,
  code: null,
  status: 500,
  ...(detail === undefined ? {} : { detail }),
});
const offline: Failure = { kind: 'offline', message: 'нет связи', code: null };

describe('unconfirmed', () => {
  it('tells «no connection» only for no answer at all', () => {
    expect(unconfirmed('flight', offline)).toBe('flight-not-written');
    expect(unconfirmed('back', offline)).toBe('back-failed');
  });

  it('tells a service failure by its own text', () => {
    expect(unconfirmed('flight', service('сервис упал', 'сервис упал'))).toEqual({
      kind: 'flight-unconfirmed',
      detail: 'сервис упал',
    });
  });

  it('tells a 5xx with no detail by the message the client made of it, not «no connection»', () => {
    expect(unconfirmed('back', service('атлас ответил ошибкой'))).toEqual({
      kind: 'back-unconfirmed',
      detail: 'атлас ответил ошибкой',
    });
  });

  it('trims the trailing punctuation and blanks of the text', () => {
    expect(unconfirmed('flight', service('x', 'Сервис упал при записи. '))).toEqual({
      kind: 'flight-unconfirmed',
      detail: 'Сервис упал при записи',
    });
    expect(unconfirmed('back', service('Ошибка…'))).toEqual({ kind: 'back-unconfirmed', detail: 'Ошибка' });
  });

  it('falls back to a generic notice when the service gave no text at all', () => {
    expect(unconfirmed('flight', service(' '))).toBe('flight-service-failed');
    expect(unconfirmed('back', service(''))).toBe('back-service-failed');
  });
});
