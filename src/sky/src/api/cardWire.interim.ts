// INTERIM: hand-written types of the B003 response schemas (spec B003, plan «Адреса и договорённости»),
// until `openapi/v1.json` with them is in main and `npm run api` generates them. Removed in task T12 of F002;
// the decoders then read the generated types and the compiler compares them with these shapes.

import type { components } from './types.gen';

type Base = components['schemas'];

/** `Way.status` of the schema. */
export type WireLinkStatus = 'established' | 'theory' | 'hypothesis' | 'interpretation';

/** `CardView.check` of the schema. */
export type WireCardCheck = 'pending' | 'deferred' | 'done' | 'failed' | 'none';

/** `Way` of a read (`GET`, flights, the trail): `to` is always a number. */
export type WireWay = Base['Way'] & {
  claim: null | string;
  status: null | WireLinkStatus;
};

/** `CardView.mentions[]` of a read. */
export interface WireMention {
  /** UTF-16 units from the start of the description. */
  start: number;
  length: number;
  to: number;
}

/** `CardView` of a read. */
export type WireCardView = Omit<Base['CardView'], 'links'> & {
  links: WireWay[];
  check: WireCardCheck;
  extended: boolean;
  corrections: string[];
  mentions: WireMention[];
};

/** `KnowledgeView` of a read, with the new fields. */
export type WireKnowledgeView = Omit<Base['KnowledgeView'], 'ways' | 'card'> & {
  ways: WireWay[];
  card: null | WireCardView;
  cardWriting: boolean;
  /** Seconds, one decimal place. */
  cardWritingP50Seconds: number;
};

/** `WrittenWay`: as `Way`, but `to` is empty for a knowledge a trial run invented. */
export type WrittenWay = Omit<WireWay, 'to'> & { to: null | number };

/** `WrittenMention`: as `WireMention`, but `to` may be empty in a trial run. */
export type WrittenMention = Omit<WireMention, 'to'> & { to: null | number };

export type WrittenCardView = Omit<WireCardView, 'links' | 'mentions'> & {
  links: WrittenWay[];
  mentions: WrittenMention[];
};

/** The answer of `POST …/card` and `POST …/card/more`. */
export type WrittenKnowledgeView = Omit<WireKnowledgeView, 'ways' | 'card'> & {
  ways: WrittenWay[];
  card: null | WrittenCardView;
  /** The service did not save it. */
  dry: boolean;
};
