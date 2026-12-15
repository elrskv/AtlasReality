import { describe, expect, it } from 'vitest';
import { cleanQuestion, submissionText } from './stubQuestions.ts';

describe('submissionText (B001 1.3.1, clarification 17: SubmissionText.Canonical)', () => {
  it('removes format characters before NFC, so a joiner does not keep a letter from its mark', () => {
    expect(submissionText('e‍́')).toBe('é');
    expect(submissionText('при​ливы')).toBe('приливы');
  });

  it('turns white space and control characters into one space and trims the ends', () => {
    expect(submissionText('  Почему \t небо\n\n голубое \u0007 ')).toBe('Почему небо голубое');
  });

  it('never cuts the length, and a lone surrogate becomes U+FFFD', () => {
    expect(submissionText('a'.repeat(1_200))).toHaveLength(1_200);
    expect(submissionText('a\ud800b')).toBe('a�b');
  });
});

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
