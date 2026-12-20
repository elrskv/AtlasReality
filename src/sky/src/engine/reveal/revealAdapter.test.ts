import { describe, expect, it } from 'vitest';
import { AnswerFog } from '../../game/reveal/answerFog';
import { emergenceOf } from '../../game/reveal/revealEngine';
import { revealTimeline } from '../../game/reveal/revealTimeline';
import type { FogSource } from './answerFogMesh';
import { EmergenceBook } from '../core/emergence';
import { engineReveal, type RevealSurface } from './revealAdapter';

/** A surface over a real book, on a sky clock that is not 0, and a log of the fog calls. */
function surface(clock: number): { surface: RevealSurface; book: EmergenceBook; log: string[] } {
  const book = new EmergenceBook();
  book.advance(clock);
  const log: string[] = [];
  return {
    book,
    log,
    surface: {
      showFog: (source: FogSource) => {
        log.push(source.state === 'none' ? 'show:none' : 'show');
      },
      hideFog: () => {
        log.push('hide');
      },
      schedule: (plan) => {
        book.schedule(plan);
      },
      clear: () => {
        book.clear();
      },
    },
  };
}

describe('engineReveal', () => {
  it('lays the moments in seconds from now, whatever the sky clock reads', () => {
    const { surface: made, book } = surface(12.3);
    const engine = engineReveal(() => made, new AnswerFog());
    engine.emerge(
      emergenceOf({ steps: [10, 11, 12], hidden: [10, 11, 12], fresh: [[10, 11]] }, revealTimeline(3)),
    );
    expect(book.starAt(10)).toBeCloseTo(13.3);
    expect(book.starAt(11)).toBeCloseTo(13.8);
    expect(book.starAt(12)).toBeCloseTo(14.3);
    expect(book.threadAt(10, 11)).toBeCloseTo(13.8);
  });

  it('shows the fog of the game and hides it', () => {
    const { surface: made, log } = surface(0);
    const engine = engineReveal(() => made, new AnswerFog());
    engine.fogShown(true);
    engine.fogShown(false);
    expect(log).toEqual(['show:none', 'hide']);
  });

  it('brings everything out at once on finish', () => {
    const { surface: made, book } = surface(5);
    const engine = engineReveal(() => made, new AnswerFog());
    engine.emerge({ stars: [{ id: 1, at: 1 }], edges: [] });
    expect(book.pending).toBe(true);
    engine.finish();
    expect(book.pending).toBe(false);
  });

  it('keeps held threads out of sight until the moments come or the reveal ends', () => {
    const { surface: made, book } = surface(3);
    const engine = engineReveal(() => made, new AnswerFog());
    engine.hold([[10, 11]]);
    expect(book.threadAt(10, 11)).toBeGreaterThan(book.now + 1000);
    engine.emerge({ stars: [], edges: [{ from: 10, to: 11, at: 1 }] });
    expect(book.threadAt(10, 11)).toBeCloseTo(4);
    engine.hold([[10, 11]]);
    engine.finish();
    expect(book.pending).toBe(false);
  });

  it('does nothing before the renderer is up', () => {
    const engine = engineReveal(() => null, new AnswerFog());
    expect(() => {
      engine.fogShown(true);
      engine.emerge({ stars: [], edges: [] });
      engine.hold([[1, 2]]);
      engine.finish();
    }).not.toThrow();
  });
});
