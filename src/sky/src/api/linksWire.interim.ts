// INTERIM, removed at task T30 of plan F002 1.2: hand-written wire types for the fields and the address of
// spec B004, written from its tables, until `openapi/v1.json` of B004 is in `main` and `npm run api` makes
// them. `types.gen.ts` is never edited by hand. At T30 the imports of this file give way to the generated
// types and the compiler compares the decoders with them.

import { bool, type Decoder } from './decode';
import type { components } from './types.gen';

type Wire = components['schemas'];

/** What B004 adds to a `Way` (every answer with a knowledge): optional here because the service may be older. */
export interface WayLinksWire {
  confirmed?: boolean | undefined;
}

/** What B004 adds to a `KnowledgeView`. */
export interface KnowledgeLinksWire {
  linksWriting?: boolean | undefined;
}

/** The 200 answer of `POST /api/knowledge/{id}/links`: a written knowledge whose `card` may be null. */
export type ProposedKnowledgeWire = Omit<Wire['WrittenKnowledgeView'], 'card'> & {
  card: Wire['WrittenCardView'] | null;
};

/** A boolean that an older service does not send: missing is `undefined`, present must be a boolean. */
export const maybeBool: Decoder<boolean | undefined, boolean | undefined> = (value, path) =>
  value === undefined ? undefined : bool(value, path);
