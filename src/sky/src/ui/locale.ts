// The locale the interface speaks. Only Russian so far (spec F001, item 13): another language is a new file in
// `locales/` of type `Locale` and a choice here. The assembly (main.ts) hands the error texts to the api layer,
// which does not import the interface.

import { ru, type Locale } from './locales/ru';

export type { Locale };

export const locale: Locale = ru;

/** Text for a service error code (ProblemDetails `type`); `null` when the locale does not know the code. */
export function errorText(code: string): string | null {
  const texts: Readonly<Record<string, string>> = locale.errors;
  // Own keys only: a code like `constructor` must not find a member of Object's prototype.
  return Object.hasOwn(texts, code) ? (texts[code] ?? null) : null;
}
