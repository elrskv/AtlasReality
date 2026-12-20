import { describe, expect, it } from 'vitest';
import { areaLabels, clampLabel, LABEL_MARGIN, LabelRoom, majorityArea, onScreen, plateFor } from './labels';
import type { Card, KnowledgeView, LargeArea, Way } from '../core/model';
import type { Star } from '../sky/stars';
import { cardOf, knowledgeView, way } from '../core/testing';

const star = (id: number, largeArea: LargeArea | null, position: Star['position'] = [id, 0, 0]): Star => ({
  id,
  name: `star ${String(id)}`,
  kind: null,
  largeArea,
  generality: 1,
  position,
  visited: false,
});

describe('majorityArea', () => {
  it('takes the most common area, the first met of equals', () => {
    expect(majorityArea(['space', 'life', 'life', null])).toBe('life');
    expect(majorityArea(['space', 'life'])).toBe('space');
  });

  it('has none where no star has an area', () => {
    expect(majorityArea([null, null])).toBeNull();
    expect(majorityArea([])).toBeNull();
  });
});

describe('onScreen', () => {
  const viewport = { width: 800, height: 600 };

  it('holds a point inside the screen, edges included', () => {
    expect(onScreen({ x: 400, y: 300 }, viewport)).toBe(true);
    expect(onScreen({ x: 0, y: 600 }, viewport)).toBe(true);
  });

  it('drops a point outside it on any side', () => {
    expect(onScreen({ x: -1, y: 300 }, viewport)).toBe(false);
    expect(onScreen({ x: 801, y: 300 }, viewport)).toBe(false);
    expect(onScreen({ x: 400, y: -1 }, viewport)).toBe(false);
    expect(onScreen({ x: 400, y: 601 }, viewport)).toBe(false);
  });
});

describe('clampLabel', () => {
  it('leaves a label that fits where it is centred', () => {
    expect(clampLabel(300, 100, 800)).toBe(250);
  });

  it('keeps a label a margin inside both edges', () => {
    expect(clampLabel(10, 100, 800)).toBe(LABEL_MARGIN);
    expect(clampLabel(790, 100, 800)).toBe(800 - 100 - LABEL_MARGIN);
  });

  it('keeps the start of a label longer than the screen in view', () => {
    expect(clampLabel(50, 900, 800)).toBe(LABEL_MARGIN);
  });
});

describe('areaLabels', () => {
  const constellations = [
    { questionId: 1, question: 'q', steps: [1, 2, 3, 99] },
    { questionId: 2, question: 'w', steps: [4] },
  ];

  it('labels a constellation with the area most of its stars have, above their middle', () => {
    const stars = [star(1, 'space', [0, 0, 0]), star(2, 'space', [100, 0, 0]), star(3, 'life', [0, 0, 0])];
    const [label] = areaLabels(constellations, stars);
    expect(label?.questionId).toBe(1);
    expect(label?.area).toBe('space');
    expect(label?.position[0]).toBeCloseTo(100 / 3);
    expect(label?.position[1]).toBeGreaterThan(0);
  });

  it('puts the larger constellation first', () => {
    const stars = [star(1, 'space'), star(2, 'space'), star(4, 'life')];
    const reversed = [constellations[1], constellations[0]].flatMap((c) => (c === undefined ? [] : [c]));
    expect(areaLabels(reversed, stars).map((l) => l.questionId)).toEqual([1, 2]);
  });

  it('leaves out a constellation with no area and ids the sky does not show', () => {
    const labels = areaLabels(constellations, [star(4, null), star(1, 'math')]);
    expect(labels.map((l) => l.questionId)).toEqual([1]);
    expect(areaLabels(constellations, [])).toEqual([]);
  });
});

describe('LabelRoom', () => {
  it('lets a label in that runs into none, and keeps out one that runs into a placed label', () => {
    const room = new LabelRoom();
    expect(room.take(0, 0, 100, 20)).toBe(true);
    expect(room.take(50, 10, 100, 20)).toBe(false);
    expect(room.take(0, 40, 100, 20)).toBe(true);
    expect(room.take(200, 0, 100, 20)).toBe(true);
  });

  it('keeps a small gap between labels and starts empty every frame', () => {
    const room = new LabelRoom();
    room.take(0, 0, 100, 20);
    expect(room.take(103, 0, 50, 20)).toBe(false);
    room.reset();
    expect(room.take(103, 0, 50, 20)).toBe(true);
  });

  it('lets a label already shown keep its place closer to another', () => {
    const room = new LabelRoom();
    room.take(0, 0, 100, 20);
    expect(room.take(103, 0, 50, 20, true)).toBe(true);
  });

  it('keeps the gap it is given, the same for a label already shown', () => {
    const room = new LabelRoom(4, 4);
    room.take(0, 0, 100, 20);
    expect(room.take(103, 0, 50, 20, true)).toBe(false);
    expect(room.take(104, 0, 50, 20, true)).toBe(true);
    expect(room.take(0, 23, 100, 20)).toBe(false);
    expect(room.take(0, 24, 100, 20)).toBe(true);
  });

  it('keeps a box that is put there by force, and keeps others from it', () => {
    const room = new LabelRoom(4, 4);
    room.occupy(0, 0, 100, 20);
    room.occupy(50, 10, 100, 20);
    expect(room.take(120, 25, 20, 10)).toBe(false);
    expect(room.take(0, 40, 100, 20)).toBe(true);
  });
});

describe('plateFor', () => {
  const stars = new Map([
    [10, star(10, null)],
    [11, star(11, null)],
    [12, star(12, null)],
  ]);
  const view = knowledgeView(1, [way(10, 'cause'), way(11)]);
  const get = (id: number): Star | undefined => stars.get(id);

  it('names a way with the caption and family of its link', () => {
    expect(plateFor(10, view, { get }, null)).toMatchObject({
      name: 'star 10',
      caption: 'связано',
      family: 'cause',
      area: null,
      isWay: true,
    });
  });

  it('adds the large area of a way from the fog', () => {
    expect(plateFor(11, view, { get }, 'earth')).toMatchObject({ caption: null, area: 'earth', isWay: true });
  });

  it('names a star that is no way by its name alone', () => {
    expect(plateFor(12, view, { get }, 'earth')).toMatchObject({ caption: null, area: null, isWay: false });
    expect(plateFor(12, null, { get }, null)?.isWay).toBe(false);
  });

  it('names a link of the card the ways do not repeat (the «атлас» mode shows it)', () => {
    const card: Card = cardOf([way(12, 'structure')], { description: 'd' });
    const withCard = knowledgeView(1, [way(10, 'cause')], card);
    expect(plateFor(12, withCard, { get }, null)).toMatchObject({ family: 'structure', isWay: true });
  });

  it('has no plate for nothing or for a star the sky does not show', () => {
    expect(plateFor(null, view, { get }, null)).toBeNull();
    expect(plateFor(77, view, { get }, null)).toBeNull();
  });

  describe('the marks of a proposed way (F002 1.2, clarification 24)', () => {
    const marks = (seen: KnowledgeView, w: Way): { aiMade: boolean; confirmed: boolean } => ({
      aiMade: seen === view && w.to !== 12,
      confirmed: seen === view && w.to === 10,
    });

    it('carries «создано ИИ» and, for a confirmed way, «из Википедии или ваше»', () => {
      expect(plateFor(10, view, { get }, null, marks)).toMatchObject({ aiMade: true, confirmed: true });
      expect(plateFor(11, view, { get }, null, marks)).toMatchObject({ aiMade: true, confirmed: false });
    });

    it('has no marks without the function, or on a star that is no way', () => {
      expect(plateFor(10, view, { get }, null)).toMatchObject({ aiMade: false, confirmed: false });
      expect(plateFor(12, view, { get }, null, marks)).toMatchObject({ aiMade: false, confirmed: false });
    });
  });
});
