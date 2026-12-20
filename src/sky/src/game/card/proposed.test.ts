// What the sky knows of the links the AI proposed (criterion 13e, 14a; clarification 23).

import { describe, expect, it } from 'vitest';
import { proposedByAi, wayMark } from './proposed';
import { cardOf, knowledgeView, way } from '../core/testing';

const claimed = (to: number, confirmed: boolean) => ({ ...way(to, 'cause'), claim: 'because', confirmed });

describe('proposedByAi', () => {
  it('without a card, with a claim on the ways: proposed', () => {
    expect(proposedByAi(knowledgeView(1, [claimed(2, true), way(3)]))).toBe(true);
  });

  it('ways of the rule carry no claim: not proposed', () => {
    expect(proposedByAi(knowledgeView(1, [way(2), way(3)]))).toBe(false);
    expect(proposedByAi(knowledgeView(1, []))).toBe(false);
  });

  it('a card has its own links: never proposed', () => {
    expect(proposedByAi(knowledgeView(1, [claimed(2, true)], cardOf()))).toBe(false);
  });
});

describe('wayMark', () => {
  it('a proposed way is made by the AI and confirmed when its target is known', () => {
    const view = knowledgeView(1, [claimed(2, true), claimed(3, false)]);
    expect(wayMark(view, claimed(2, true))).toEqual({ aiMade: true, confirmed: true });
    expect(wayMark(view, claimed(3, false))).toEqual({ aiMade: true, confirmed: false });
  });

  it('a way by the rule or of a card has no mark', () => {
    expect(wayMark(knowledgeView(1, [way(2)]), way(2))).toEqual({ aiMade: false, confirmed: false });
    const withCard = knowledgeView(1, [], cardOf([claimed(2, true)]));
    expect(wayMark(withCard, claimed(2, true))).toEqual({ aiMade: false, confirmed: false });
  });
});
