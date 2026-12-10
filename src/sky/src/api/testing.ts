// Error texts for the api's tests: the interface's locale is the assembly's to hand in (main.ts), not the api's.

import type { ErrorTexts } from './http';

export const TEST_TEXTS: ErrorTexts = {
  offline: 'offline text',
  serviceError: 'service error text',
  malformed: 'malformed text',
  forCode: (code) => (code === 'nothing-behind' ? 'nothing behind text' : null),
};
