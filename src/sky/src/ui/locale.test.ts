import { describe, expect, it } from 'vitest';
import { errorText, locale, type Locale } from './locale';
import { ru } from './locales/ru';

describe('locale', () => {
  it('a locale is the shape of ru: a missing key does not compile', () => {
    const complete: Locale = ru;
    // @ts-expect-error `api` is missing: the compiler rejects an incomplete locale.
    const incomplete: Locale = { ...ru, api: undefined };
    expect(complete).toBe(locale);
    expect(incomplete).toBeDefined();
  });

  it('gives a text to every code the service has, and to forbidden-origin', () => {
    for (const code of Object.keys(ru.errors))
      expect(errorText(code)).toBe(Object.entries(ru.errors).find(([key]) => key === code)?.[1]);
    for (const code of [
      'invalid-input',
      'not-found',
      'ai-timeout',
      'ai-bad-answer',
      'ai-unavailable',
      'nothing-behind',
      'forbidden-origin',
    ]) {
      expect(errorText(code)).not.toBeNull();
    }
  });

  it('knows nothing of an unknown code', () => {
    expect(errorText('something-new')).toBeNull();
    expect(errorText('constructor')).toBeNull();
  });
});
