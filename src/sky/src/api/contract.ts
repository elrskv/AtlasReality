// The shapes of the service's answers (spec B001, section «Поведение»), checked and turned into the game's
// words. Field names are checked against types.gen.ts, generated from src/Atlas.Api/openapi/v1.json
// by `npm run api`: a field the description lacks does not compile. The values are still checked at run
// time — the description is a promise, the answer is the fact.
// Codes of kinds and families are those of the schema (`atlas.knowledge.kind`, `atlas.link_family.code`);
// an unknown code is drawn as unknown rather than failing the whole answer.

import {
  CARD_CHECKS,
  KNOWLEDGE_KINDS,
  KNOWLEDGE_ORIGINS,
  LARGE_AREAS,
  LINK_FAMILIES,
  LINK_STATUSES,
  VERIFICATIONS,
  type AnsweredQuestion,
  type Arrival,
  type Card,
  type CardCheck,
  type CardLink,
  type ConstellationInfo,
  type KnowledgeView,
  type LinkStatus,
  type Mention,
  type RouteStep,
  type SkySnapshot,
  type StarInfo,
  type Trail,
  type Way,
  type WrittenKnowledge,
  type KnowledgeKind,
  type KnowledgeOrigin,
  type Verification,
} from '../game/core/model';
import {
  array,
  bool,
  count,
  fields,
  id,
  instant,
  known,
  nullable,
  num,
  str,
  noneOrThree,
  oneOf,
  type Decoder,
} from './decode';
import {
  maybeBool,
  type KnowledgeLinksWire,
  type ProposedKnowledgeWire,
  type WayLinksWire,
} from './linksWire.interim';
import type { components } from './types.gen';

type Wire = components['schemas'];
// The B003 schemas (spec F002, task T12: generated, the interim hand-written types are gone).
type WireCardCheck = Wire['CardCheck'];
type WireLinkStatus = Wire['EpistemicStatus'];
type WireWay = Wire['Way'];
type WireMention = Wire['Mention'];
type WireCardView = Wire['CardView'];
type WireKnowledgeView = Wire['KnowledgeView'];
type WrittenWay = Wire['WrittenWay'];
type WrittenMention = Wire['WrittenMention'];
type WrittenCardView = Wire['WrittenCardView'];
type WrittenKnowledgeView = Wire['WrittenKnowledgeView'];

/** `true` only when two sets of codes are the same, both ways. */
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
type Holds<T extends true> = T;
/** The game's codes are the service's codes: a code added on either side does not compile. */
export type KindsAgree = Holds<Same<KnowledgeKind, Wire['KnowledgeKind']>>;
export type OriginsAgree = Holds<Same<KnowledgeOrigin, Wire['KnowledgeOrigin']>>;
export type VerificationsAgree = Holds<Same<Verification, Wire['Verification']>>;
export type ChecksAgree = Holds<Same<CardCheck, WireCardCheck>>;
export type StatusesAgree = Holds<Same<LinkStatus, WireLinkStatus>>;

const kind = nullable(known(KNOWLEDGE_KINDS));
const largeArea = nullable(known(LARGE_AREAS));

const star: Decoder<StarInfo, Wire['StarInfo']> = (value, path) => {
  const f = fields<Wire['StarInfo']>(value, path);
  return {
    id: f.get('id', id),
    name: f.get('name', str),
    kind: f.get('kind', kind),
    largeArea: f.get('largeArea', largeArea),
    generality: f.get('generality', count),
    visited: f.get('visited', bool),
  };
};

const constellation: Decoder<ConstellationInfo, Wire['ConstellationInfo']> = (value, path) => {
  const f = fields<Wire['ConstellationInfo']>(value, path);
  return {
    questionId: f.get('questionId', id),
    question: f.get('question', str),
    steps: f.get('steps', array(id)),
  };
};

export const decodeSky: Decoder<SkySnapshot, Wire['SkySnapshot']> = (value, path) => {
  const f = fields<Wire['SkySnapshot']>(value, path);
  return {
    constellations: f.get('constellations', array(constellation)),
    stars: f.get('stars', array(star)),
    standingAt: f.get('standingAt', nullable(id)),
  };
};

// The read and the written schemas agree on every field but the ones that may lack a target. The shared
// fields are decoded once against the read schema; these checks keep that honest for the written one.
export type WaysAgree = Holds<Same<Omit<WireWay, 'to'>, Omit<WrittenWay, 'to'>>>;
export type MentionsAgree = Holds<Same<Omit<WireMention, 'to'>, Omit<WrittenMention, 'to'>>>;
export type CardsAgree = Holds<
  Same<Omit<WireCardView, 'links' | 'mentions'>, Omit<WrittenCardView, 'links' | 'mentions'>>
>;
export type ViewsAgree = Holds<
  Same<Omit<WireKnowledgeView, 'ways' | 'card'>, Omit<WrittenKnowledgeView, 'ways' | 'card' | 'dry'>>
>;

/** A way with its target `to`, already decoded against its own schema. */
function linkOf<To extends number | null>(
  value: unknown,
  path: string,
  to: To,
): CardLink & { readonly to: To } {
  const f = fields<Omit<WireWay, 'to'> & WayLinksWire>(value, path);
  return {
    to,
    name: f.get('name', str),
    kind: f.get('kind', kind),
    family: f.get('family', nullable(known(LINK_FAMILIES))),
    label: f.get('label', nullable(str)),
    claim: f.get('claim', nullable(str)),
    status: f.get('status', nullable(known(LINK_STATUSES))),
    confirmed: f.get('confirmed', maybeBool) ?? false,
  };
}

const way: Decoder<Way, WireWay> = (value, path) =>
  linkOf(value, path, fields<WireWay>(value, path).get('to', id));

/** The target of a written answer: empty only in a trial (B003: `to` is null only when `dry`). */
const writtenTarget = (dry: boolean): Decoder<number | null, WrittenWay['to']> => (dry ? nullable(id) : id);

const writtenLink =
  (dry: boolean): Decoder<CardLink, WrittenWay> =>
  (value, path) =>
    linkOf(value, path, fields<WrittenWay>(value, path).get('to', writtenTarget(dry)));

/** A mention with its target `to`, already decoded against its own schema. */
function mentionOf(value: unknown, path: string, to: number | null): Mention {
  const f = fields<Omit<WireMention, 'to'>>(value, path);
  return { start: f.get('start', count), length: f.get('length', count), to };
}

const mention: Decoder<Mention, WireMention> = (value, path) =>
  mentionOf(value, path, fields<WireMention>(value, path).get('to', id));

const writtenMention =
  (dry: boolean): Decoder<Mention, WrittenMention> =>
  (value, path) =>
    mentionOf(value, path, fields<WrittenMention>(value, path).get('to', writtenTarget(dry)));

/** A card with its links and mentions, already decoded against their own schema. */
function cardOf(value: unknown, path: string, parts: Pick<Card, 'links' | 'mentions'>): Card {
  const f = fields<Omit<WireCardView, 'links' | 'mentions'>>(value, path);
  return {
    description: f.get('description', str),
    verification: f.get('verification', oneOf(VERIFICATIONS)),
    check: f.get('check', oneOf(CARD_CHECKS)),
    extended: f.get('extended', bool),
    corrections: f.get('corrections', array(str)),
    ...parts,
  };
}

const card: Decoder<Card, WireCardView> = (value, path) => {
  const f = fields<WireCardView>(value, path);
  return cardOf(value, path, {
    links: f.get('links', array(way)),
    mentions: f.get('mentions', array(mention)),
  });
};

const writtenCard =
  (dry: boolean): Decoder<Card, WrittenCardView> =>
  (value, path) => {
    const f = fields<WrittenCardView>(value, path);
    return cardOf(value, path, {
      links: f.get('links', array(writtenLink(dry))),
      mentions: f.get('mentions', array(writtenMention(dry))),
    });
  };

const areaNode: Decoder<{ readonly id: number; readonly name: string }, Wire['AreaNodeView']> = (
  value,
  path,
) => {
  const f = fields<Wire['AreaNodeView']>(value, path);
  return { id: f.get('id', id), name: f.get('name', str) };
};

/** A knowledge with its ways and card, already decoded against their own schema. */
function viewOf(value: unknown, path: string, parts: Pick<KnowledgeView, 'ways' | 'card'>): KnowledgeView {
  const f = fields<Omit<WireKnowledgeView, 'ways' | 'card'> & KnowledgeLinksWire>(value, path);
  const linksWriting = f.get('linksWriting', maybeBool);
  const largeAreas = f.get('largeAreas', array(known(LARGE_AREAS))).filter((area) => area !== null);
  return {
    star: {
      id: f.get('id', id),
      name: f.get('name', str),
      kind: f.get('kind', kind),
      largeArea: largeAreas[0] ?? null,
      generality: f.get('generality', count),
    },
    origin: f.get('origin', oneOf(KNOWLEDGE_ORIGINS)),
    largeAreas,
    areaNodes: f.get('areaNodes', array(areaNode)),
    articleStart: f.get('articleStart', nullable(str)),
    ways: parts.ways,
    fogCount: f.get('fogCount', count),
    card: parts.card,
    cardWriting: f.get('cardWriting', bool),
    linksWriting: linksWriting ?? false,
    linksAsk: linksWriting !== undefined,
    cardWritingP50Seconds: f.get('cardWritingP50Seconds', num),
    trial: null,
  };
}

export const decodeKnowledge: Decoder<KnowledgeView, WireKnowledgeView> = (value, path) => {
  const f = fields<WireKnowledgeView>(value, path);
  return viewOf(value, path, { ways: f.get('ways', array(way)), card: f.get('card', nullable(card)) });
};

/**
 * The answer of writing a card or extending it: the knowledge as a read would give it, and whether it was a
 * trial. It always carries a card; an empty target is allowed only in a trial. The game's ways are the links
 * that lead somewhere; the card keeps all its links.
 */
export const decodeWritten: Decoder<WrittenKnowledge, WrittenKnowledgeView> = (value, path) => {
  const f = fields<WrittenKnowledgeView>(value, path);
  const dry = f.get('dry', bool);
  const { ways, untargeted } = withTargets(f.get('ways', array(writtenLink(dry))));
  return { view: viewOf(value, path, { ways, card: f.get('card', writtenCard(dry)) }), dry, untargeted };
};

/** The answer of asking for links (B004): as a written one, but a star with no card has none. */
export const decodeProposed: Decoder<WrittenKnowledge, ProposedKnowledgeWire> = (value, path) => {
  const f = fields<ProposedKnowledgeWire>(value, path);
  const dry = f.get('dry', bool);
  const { ways, untargeted } = withTargets(f.get('ways', array(writtenLink(dry))));
  const card = f.get('card', nullable(writtenCard(dry)));
  return { view: viewOf(value, path, { ways, card }), dry, untargeted };
};

/** The links that lead somewhere, as ways, and how many did not. */
function withTargets(links: readonly CardLink[]): { ways: Way[]; untargeted: number } {
  const ways = links.filter((link): link is Way => link.to !== null);
  return { ways, untargeted: links.length - ways.length };
}

const routeStep: Decoder<RouteStep, Wire['RouteStepView']> = (value, path) => {
  const f = fields<Wire['RouteStepView']>(value, path);
  return { knowledge: f.get('knowledgeId', id), name: f.get('name', str), why: f.get('why', str) };
};

export const decodeAnswer: Decoder<AnsweredQuestion, Wire['QuestionView']> = (value, path) => {
  const f = fields<Wire['QuestionView']>(value, path);
  return {
    id: f.get('id', id),
    question: f.get('question', str),
    answer: f.get('answer', str),
    verification: f.get('verification', oneOf(VERIFICATIONS)),
    route: f.get('route', array(routeStep)),
    next: f.get('next', noneOrThree(str)),
    askedAt: f.get('askedAt', instant),
  };
};

export const decodeTrail: Decoder<Trail, Wire['TrailView']> = (value, path) => {
  const f = fields<Wire['TrailView']>(value, path);
  return { standingAt: f.get('standingAt', nullable(id)), cameFrom: f.get('cameFrom', nullable(id)) };
};

export const decodeArrival: Decoder<Arrival, Wire['Arrival']> = (value, path) => {
  const f = fields<Wire['Arrival']>(value, path);
  return {
    trail: f.get('trail', decodeTrail),
    knowledge: f.get('knowledge', decodeKnowledge),
    firstVisit: f.get('firstVisit', bool),
  };
};
