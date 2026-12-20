// The words of the game, as the glossary (docs/analysis/glossary.ru.md) names them.
// These types are what the game knows about the atlas; the api layer maps the service's answers onto them.

/** The number of a knowledge: given once, never changes (glossary: «номер знания»). */
export type KnowledgeId = number;

/** The number of a question in the author's layer. */
export type QuestionId = number;

/**
 * The ten kinds of knowledge (glossary: «вид знания»), by the codes of `atlas.knowledge.kind`;
 * `null` where the kind is not known yet.
 */
export type KnowledgeKind =
  | 'person'
  | 'place'
  | 'work'
  | 'organization'
  | 'event'
  | 'natural_object'
  | 'artifact'
  | 'concept'
  | 'overview'
  | 'fictional';

export const KNOWLEDGE_KINDS: readonly KnowledgeKind[] = [
  'person',
  'place',
  'work',
  'organization',
  'event',
  'natural_object',
  'artifact',
  'concept',
  'overview',
  'fictional',
];

/** The six families of links, by the codes of `atlas.link_family` (glossary: «семейство связи»). */
export type LinkFamily =
  'explanation' | 'application' | 'kinship_dispute' | 'structure' | 'history' | 'cause';

export const LINK_FAMILIES: readonly LinkFamily[] = [
  'explanation',
  'application',
  'kinship_dispute',
  'structure',
  'history',
  'cause',
];

/**
 * The 18 large areas (glossary: «большая область»), by the codes of `draft.large_area`. The list is the
 * assistant's hypothesis of probe 020; the windows hold the Russian names.
 */
export type LargeArea =
  | 'math'
  | 'physics'
  | 'chemistry'
  | 'space'
  | 'earth'
  | 'life'
  | 'medicine'
  | 'mind'
  | 'language'
  | 'tech'
  | 'society'
  | 'history'
  | 'military'
  | 'religion'
  | 'philosophy'
  | 'art'
  | 'sport'
  | 'everyday';

export const LARGE_AREAS: readonly LargeArea[] = [
  'math',
  'physics',
  'chemistry',
  'space',
  'earth',
  'life',
  'medicine',
  'mind',
  'language',
  'tech',
  'society',
  'history',
  'military',
  'religion',
  'philosophy',
  'art',
  'sport',
  'everyday',
];

/** Where a knowledge came from (B001 `KnowledgeOrigin`): an article, the AI, the author. */
export type KnowledgeOrigin = 'wikipedia' | 'ai' | 'author';

export const KNOWLEDGE_ORIGINS: readonly KnowledgeOrigin[] = ['wikipedia', 'ai', 'author'];

/**
 * How far a text is checked (glossary: «ступень проверки»): created by the AI, checked by the AI again,
 * has a source, checked by a person. The mark the author sees follows it (section 93).
 */
export type Verification = 'ai_created' | 'ai_verified' | 'has_source' | 'human_verified';

export const VERIFICATIONS: readonly Verification[] = [
  'ai_created',
  'ai_verified',
  'has_source',
  'human_verified',
];

/** What places and draws a knowledge on the sky. */
export interface KnowledgeBasics {
  readonly id: KnowledgeId;
  readonly name: string;
  readonly kind: KnowledgeKind | null;
  /** The main large area; `null` when the knowledge has none or the code is unknown. */
  readonly largeArea: LargeArea | null;
  /** How general the knowledge is: the number of articles that link to it (game design, section 7). */
  readonly generality: number;
}

/** What a window knows of a knowledge the sky does not show yet: enough to put its star on the sky. */
export interface KnownStar {
  readonly id: KnowledgeId;
  readonly name: string;
  readonly kind: KnowledgeKind | null;
}

/** A knowledge as a star on the author's sky. */
export interface StarInfo extends KnowledgeBasics {
  /** The author has been at this star: it burns. */
  readonly visited: boolean;
}

/** A question on the sky: its route drawn as a constellation. */
export interface ConstellationInfo {
  readonly questionId: QuestionId;
  readonly question: string;
  /** The knowledge of the route, in order. */
  readonly steps: readonly KnowledgeId[];
}

/** What the sky shows when it opens (use case 3). */
export interface SkySnapshot {
  readonly constellations: readonly ConstellationInfo[];
  readonly stars: readonly StarInfo[];
  /** The star the author stands at; `null` before the first flight. */
  readonly standingAt: KnowledgeId | null;
}

/** The second pass over a card (spec F002, clarification 5): waiting, put off, done, failed, not assigned. */
export type CardCheck = 'pending' | 'deferred' | 'done' | 'failed' | 'none';

export const CARD_CHECKS: readonly CardCheck[] = ['pending', 'deferred', 'done', 'failed', 'none'];

/** How sure a link's claim is (B003: `Way.status`). */
export type LinkStatus = 'established' | 'theory' | 'hypothesis' | 'interpretation';

export const LINK_STATUSES: readonly LinkStatus[] = ['established', 'theory', 'hypothesis', 'interpretation'];

/**
 * A link of a card. In an answer of a dry run (a trial card) the knowledge it leads to may not exist yet:
 * `to` is then `null` and the link is only text.
 */
export interface CardLink {
  readonly to: KnowledgeId | null;
  readonly name: string;
  readonly kind: KnowledgeKind | null;
  /** `null` for a way from the fog that has no family yet. */
  readonly family: LinkFamily | null;
  /** The caption of the link, e.g. «состоит из»; `null` for a way from the fog. */
  readonly label: string | null;
  /** One sentence: what binds the two knowledge; `null` for a way made by the rule. */
  readonly claim: string | null;
  /** `null` for a way made by the rule. */
  readonly status: LinkStatus | null;
  /** The target is in the registry or the author's own (B004: `Way.confirmed`); a service without it reads as false. */
  readonly confirmed: boolean;
}

/** A way out of a star: a link from a card or a candidate from the fog (glossary: «путь»). It always has a target. */
export interface Way extends CardLink {
  readonly to: KnowledgeId;
}

/** A word of a card's description that is a star itself; offsets are in UTF-16 units of the description. */
export interface Mention {
  readonly start: number;
  readonly length: number;
  /** `null` only in a trial answer: the knowledge is not created yet. */
  readonly to: KnowledgeId | null;
}

/** A card the AI has written about a knowledge (glossary: «карточка»). */
export interface Card {
  readonly description: string;
  readonly verification: Verification;
  readonly check: CardCheck;
  /** The card has been extended once with «ещё». */
  readonly extended: boolean;
  /** What the second pass corrected, as short Russian sentences; may be empty. */
  readonly corrections: readonly string[];
  /** Words of the description that are stars, in order, without overlaps. */
  readonly mentions: readonly Mention[];
  /** All links of the card: the «atlas» mode shows them at once. */
  readonly links: readonly CardLink[];
}

/** A knowledge as the sky sees it on arrival (use cases 5 and 7). */
export interface KnowledgeView {
  readonly star: KnowledgeBasics;
  /** `ai` and `author`: no Wikipedia article behind it. */
  readonly origin: KnowledgeOrigin;
  /** One or two large areas, main first; unknown codes are left out. */
  readonly largeAreas: readonly LargeArea[];
  /** Areas that are knowledge themselves, at most four, in order (glossary: «область-знание»). */
  readonly areaNodes: readonly { readonly id: KnowledgeId; readonly name: string }[];
  /** The opening of the Wikipedia article; `null` for a knowledge outside the registry. */
  readonly articleStart: string | null;
  /** The first ways, in the order the service gives them. */
  readonly ways: readonly Way[];
  /** How many more ways lie in the fog. */
  readonly fogCount: number;
  readonly card: Card | null;
  /** A card is being written now (some device asked the service to write it). */
  readonly cardWriting: boolean;
  /** The AI is proposing links for this knowledge now (B004); apart from `cardWriting`. */
  readonly linksWriting: boolean;
  /** The service carried `linksWriting`: it has the «ask the AI for links» address. False hides that branch (until T30). */
  readonly linksAsk: boolean;
  /** The median time of writing a card, seconds (the service's own figure, 8 until it has data). */
  readonly cardWritingP50Seconds: number;
  /**
   * Set by the game, never by the decoder of a read: this knowledge came from a dry run, and the card or
   * its extension in it is a trial one.
   */
  readonly trial: 'card' | 'more' | 'links' | null;
  /**
   * Set only by the page's own view of a star the service does not know (an unkept trial answer named it,
   * BUG-017): no card can be written there (spec F002 1.1, §161).
   */
  readonly pageOnly?: true;
}

/** The answer to writing a card or extending it. */
export interface WrittenKnowledge {
  readonly view: KnowledgeView;
  /** The service did not save it: a trial run. */
  readonly dry: boolean;
  /** How many ways of the answer came without a target (a trial names a star the service does not know yet). */
  readonly untargeted: number;
}

/** One step of a route: the knowledge and why it is here. */
export interface RouteStep {
  readonly knowledge: KnowledgeId;
  readonly name: string;
  readonly why: string;
}

/** A question with its answer (use cases 1 and 2). */
export interface AnsweredQuestion {
  readonly id: QuestionId;
  readonly question: string;
  readonly answer: string;
  readonly verification: Verification;
  readonly route: readonly RouteStep[];
  /**
   * Three suggested next questions; none for the questions asked by the probes before the product,
   * which did not write them (B001, from the backend session, 9 December).
   */
  readonly next: readonly [] | readonly [string, string, string];
  /** When the question was asked, ms since the epoch. */
  readonly askedAt: number;
}

/** Where the author stands and where they came from, for this session (glossary: «след»). */
export interface Trail {
  readonly standingAt: KnowledgeId | null;
  readonly cameFrom: KnowledgeId | null;
}

/** The answer to a flight or to «Назад». */
export interface Arrival {
  readonly trail: Trail;
  readonly knowledge: KnowledgeView;
  /** The first entry into the star: a visit was written. */
  readonly firstVisit: boolean;
}
