import { describe, expect, it } from 'vitest';
import { cleanQuestion } from './stubQuestions.ts';

describe('cleanQuestion', () => {
  it('turns control characters into spaces, collapses them and trims', () => {
    expect(cleanQuestion('  Почему \t небо\n\n голубое \u0007 ')).toBe('Почему небо голубое');
  });

  it('cuts to 1 000 characters without splitting a surrogate pair', () => {
    expect(cleanQuestion('a'.repeat(1_200))).toHaveLength(1_000);
    expect(cleanQuestion(`${'a'.repeat(999)}😀`)).toBe('a'.repeat(999));
    expect(cleanQuestion(`${'a'.repeat(998)}😀`)).toHaveLength(1_000);
  });
});
