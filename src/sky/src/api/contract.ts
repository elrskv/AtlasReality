// The shapes of the service's answers (spec B001, section «Поведение»), checked and turned into the game's
// words. Field names are checked against types.gen.ts, generated from src/Atlas.Service/openapi/v1.json
// by `npm run api`: a field the description lacks does not compile. The values are still checked at run
// time — the description is a promise, the answer is the fact.
// Codes of kinds and families are those of the schema (`atlas.knowledge.kind`, `atlas.link_family.code`);
// an unknown code is drawn as unknown rather than failing the whole answer.

import {
  KNOWLEDGE_KINDS,
  KNOWLEDGE_ORIGINS,
  LARGE_AREAS,
  LINK_FAMILIES,
  VERIFICATIONS,
  type AnsweredQuestion,
  type Arrival,
  type Card,
  type ConstellationInfo,
  type KnowledgeView,
  type QuestionSummary,
  type RouteStep,
  type SkySnapshot,
  type StarInfo,
  type Trail,
  type Way,
  type KnowledgeKind,
  type KnowledgeOrigin,
  type Verification,
} from '../game/model';
import {
  array,
  bool,
  count,
  fields,
  id,
  instant,
  known,
  nullable,
  str,
  noneOrThree,
  oneOf,
  type Decoder,
} from './decode';
import type { components } from './types.gen';

type Wire = components['schemas'];

/** `true` only when two sets of codes are the same, both ways. */
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
type Holds<T extends true> = T;
/** The game's codes are the service's codes: a code added on either side does not compile. */
export type KindsAgree = Holds<Same<KnowledgeKind, Wire['KnowledgeKind']>>;
export type OriginsAgree = Holds<Same<KnowledgeOrigin, Wire['KnowledgeOrigin']>>;
export type VerificationsAgree = Holds<Same<Verification, Wire['Verification']>>;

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

const way: Decoder<Way, Wire['Way']> = (value, path) => {
  const f = fields<Wire['Way']>(value, path);
  return {
    to: f.get('to', id),
    name: f.get('name', str),
    kind: f.get('kind', kind),
    family: f.get('family', nullable(known(LINK_FAMILIES))),
    label: f.get('label', nullable(str)),
  };
};

const card: Decoder<Card, Wire['CardView']> = (value, path) => {
  const f = fields<Wire['CardView']>(value, path);
  return {
    description: f.get('description', str),
    verification: f.get('verification', oneOf(VERIFICATIONS)),
    links: f.get('links', array(way)),
  };
};

const areaNode: Decoder<{ readonly id: number; readonly name: string }, Wire['AreaNodeView']> = (
  value,
  path,
) => {
  const f = fields<Wire['AreaNodeView']>(value, path);
  return { id: f.get('id', id), name: f.get('name', str) };
};

export const decodeKnowledge: Decoder<KnowledgeView, Wire['KnowledgeView']> = (value, path) => {
  const f = fields<Wire['KnowledgeView']>(value, path);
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
    ways: f.get('ways', array(way)),
    fogCount: f.get('fogCount', count),
    card: f.get('card', nullable(card)),
  };
};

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

const questionSummary: Decoder<QuestionSummary, Wire['QuestionSummary']> = (value, path) => {
  const f = fields<Wire['QuestionSummary']>(value, path);
  return { id: f.get('id', id), question: f.get('question', str), askedAt: f.get('askedAt', instant) };
};

/** The list of asked questions: a bare array, newest first by the time asked (B001, `ListQuestions`). */
export const decodeQuestions: Decoder<readonly QuestionSummary[], Wire['QuestionSummary'][]> =
  array(questionSummary);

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
