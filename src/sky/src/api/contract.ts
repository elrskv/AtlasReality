// The shapes of the service's answers (spec B001, section «Поведение»), checked and turned into the game's
// words. Until the service publishes src/Atlas.Service/openapi/v1.json, the field names here are written
// by hand from the table of addresses in B001; task T27 checks them against the generated description.
// Codes of kinds and families are those of the schema (`atlas.knowledge.kind`, `atlas.link_family.code`);
// an unknown code is drawn as unknown rather than failing the whole answer.

import {
  KNOWLEDGE_KINDS,
  LARGE_AREAS,
  LINK_FAMILIES,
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
  type Decoder,
} from './decode';

const kind = nullable(known(KNOWLEDGE_KINDS));
const largeArea = nullable(known(LARGE_AREAS));

const star: Decoder<StarInfo> = (value, path) => {
  const f = fields(value, path);
  return {
    id: f.get('id', id),
    name: f.get('name', str),
    kind: f.get('kind', kind),
    largeArea: f.get('largeArea', largeArea),
    generality: f.get('generality', count),
    visited: f.get('visited', bool),
  };
};

const constellation: Decoder<ConstellationInfo> = (value, path) => {
  const f = fields(value, path);
  return {
    questionId: f.get('questionId', id),
    question: f.get('question', str),
    steps: f.get('steps', array(id)),
  };
};

export const decodeSky: Decoder<SkySnapshot> = (value, path) => {
  const f = fields(value, path);
  return {
    constellations: f.get('constellations', array(constellation)),
    stars: f.get('stars', array(star)),
    standingAt: f.get('standingAt', nullable(id)),
  };
};

const way: Decoder<Way> = (value, path) => {
  const f = fields(value, path);
  return {
    to: f.get('to', id),
    name: f.get('name', str),
    kind: f.get('kind', kind),
    family: f.get('family', nullable(known(LINK_FAMILIES))),
    label: f.get('label', nullable(str)),
  };
};

const card: Decoder<Card> = (value, path) => {
  const f = fields(value, path);
  return { description: f.get('description', str), links: f.get('links', array(way)) };
};

const areaNode: Decoder<{ readonly id: number; readonly name: string }> = (value, path) => {
  const f = fields(value, path);
  return { id: f.get('id', id), name: f.get('name', str) };
};

export const decodeKnowledge: Decoder<KnowledgeView> = (value, path) => {
  const f = fields(value, path);
  const largeAreas = f.get('largeAreas', array(known(LARGE_AREAS))).filter((area) => area !== null);
  return {
    star: {
      id: f.get('id', id),
      name: f.get('name', str),
      kind: f.get('kind', kind),
      largeArea: largeAreas[0] ?? null,
      generality: f.get('generality', count),
    },
    largeAreas,
    areaNodes: f.get('areaNodes', array(areaNode)),
    articleStart: f.get('articleStart', nullable(str)),
    ways: f.get('ways', array(way)),
    fogCount: f.get('fogCount', count),
    card: f.get('card', nullable(card)),
  };
};

const routeStep: Decoder<RouteStep> = (value, path) => {
  const f = fields(value, path);
  return { knowledge: f.get('knowledgeId', id), name: f.get('name', str), why: f.get('why', str) };
};

export const decodeAnswer: Decoder<AnsweredQuestion> = (value, path) => {
  const f = fields(value, path);
  return {
    id: f.get('id', id),
    question: f.get('question', str),
    answer: f.get('answer', str),
    route: f.get('route', array(routeStep)),
    next: f.get('next', noneOrThree(str)),
    askedAt: f.get('askedAt', instant),
  };
};

const questionSummary: Decoder<QuestionSummary> = (value, path) => {
  const f = fields(value, path);
  return { id: f.get('id', id), question: f.get('question', str), askedAt: f.get('askedAt', instant) };
};

export const decodeQuestions: Decoder<readonly QuestionSummary[]> = (value, path) =>
  fields(value, path).get('items', array(questionSummary));

export const decodeTrail: Decoder<Trail> = (value, path) => {
  const f = fields(value, path);
  return { standingAt: f.get('standingAt', nullable(id)), cameFrom: f.get('cameFrom', nullable(id)) };
};

export const decodeArrival: Decoder<Arrival> = (value, path) => {
  const f = fields(value, path);
  return {
    trail: f.get('trail', decodeTrail),
    knowledge: f.get('knowledge', decodeKnowledge),
    firstVisit: f.get('firstVisit', bool),
  };
};
