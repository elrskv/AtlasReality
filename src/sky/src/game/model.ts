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

/** A way out of a star: a link from a card or a candidate from the fog (glossary: «путь»). */
export interface Way {
  readonly to: KnowledgeId;
  readonly name: string;
  readonly kind: KnowledgeKind | null;
  /** `null` for a way from the fog that has no family yet. */
  readonly family: LinkFamily | null;
  /** The caption of the link, e.g. «состоит из»; `null` for a way from the fog. */
  readonly label: string | null;
}

/** A card the AI has written about a knowledge (glossary: «карточка»). */
export interface Card {
  readonly description: string;
  readonly verification: Verification;
  /** All links of the card: the «atlas» mode shows them at once. */
  readonly links: readonly Way[];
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

/** A question in the list of asked questions (to find an answer after a lost connection). */
export interface QuestionSummary {
  readonly id: QuestionId;
  readonly question: string;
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
