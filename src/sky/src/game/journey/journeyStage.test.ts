// The journey as the stage of the reveal waits while something else holds the camera (criterion 13h).

import { describe, expect, it } from 'vitest';
import { Bench } from './journeyTesting';
import { JourneyStage } from './journeyStage';
import { LinksShow } from '../card/linksShow';
import { bench } from '../card/linksShowTesting';
import { stubApi } from '../core/testing';

describe('JourneyStage busy', () => {
  it('13h: flies only when the journey does, without a busy', () => {
    const b = new Bench();
    const stage = new JourneyStage(b.make(stubApi()), b.stars);
    expect(stage.flying).toBe(false);
  });

  it('13h: counts as flying while busy says so, and stops when it does', () => {
    const b = new Bench();
    let busy = true;
    const stage = new JourneyStage(b.make(stubApi()), b.stars, () => busy);
    expect(stage.flying).toBe(true);
    busy = false;
    expect(stage.flying).toBe(false);
  });
});

describe('LinksShow busy', () => {
  it('13h: busy while the threads fade back and until the camera has come back', () => {
    const t = bench();
    let gliding = false;
    const show = new LinksShow({
      store: t.store,
      book: t.book,
      camera: t.camera,
      turn: t.turn,
      journey: { standingAt: t.standingAt, card: t.card },
      answer: { ready: t.ready, revealing: t.revealing },
      gliding: () => gliding,
    });
    expect(show.busy()).toBe(false);
    show.begin(2);
    t.settle();
    expect(show.busy()).toBe(false);
    t.revealing.value = true;
    gliding = true;
    expect(show.busy()).toBe(true);
    gliding = false;
    expect(show.busy()).toBe(false);
    // The camera of the reveal's own flights is not the show's business.
    gliding = true;
    expect(show.busy()).toBe(false);
  });

  it('13h: busy while the threads fade after an end', () => {
    const t = bench();
    t.show.begin(2);
    t.settle();
    t.show.end('escape');
    expect(t.show.busy()).toBe(true);
    t.turn.advance(0.4);
    expect(t.show.busy()).toBe(false);
  });
});
