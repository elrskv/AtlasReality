import { describe, expect, it } from 'vitest';
import { AnswerFog } from './answerFog';
import { AnswerReveal } from './answerReveal';
import { FakeStage, FakeStore, FakeVeil, arrive, routeOf, run, ANSWER } from './answerRevealFakes';
import { fogReading } from './fogReading';

function bench() {
  const fog = new AnswerFog();
  const veil = new FakeVeil();
  const reveal = new AnswerReveal(new FakeStage(), fog, veil, new FakeStore());
  const read = () => fogReading({ fog, reveal, stars: { veiledIds: () => [...veil.hidden] } });
  return { fog, reveal, veil, read };
}

describe('fogReading', () => {
  it('tells nothing of a sky with no fog', () => {
    const { read } = bench();
    expect(read()).toMatchObject({ state: 'none', share: 0, phase: 'idle', question: null, veiled: [] });
  });

  it('tells the waiting fog: the centre, the radius, the density', async () => {
    const { reveal, read } = bench();
    reveal.waiting([5, 6, 7]);
    reveal.advance(1);
    const waiting = read();
    expect(waiting.state).toBe('waiting');
    expect(waiting.phase).toBe('waiting');
    expect(waiting.centre).toEqual([5, 6, 7]);
    expect(waiting.radius).toBeGreaterThan(0);
    expect(waiting.density).toBeGreaterThan(0);
    await Promise.resolve();
  });

  it('tells the reveal: the share gone, the stars still veiled, the question', async () => {
    const { reveal, veil, read } = bench();
    void arrive(reveal, ANSWER, routeOf([10, 11, 12]));
    veil.veil([10, 11, 12]);
    await run(reveal, 1.5);
    const mid = read();
    expect(mid.state).toBe('revealing');
    expect(mid.share).toBeGreaterThan(0);
    expect(mid.share).toBeLessThan(1);
    expect(mid.question).toBe(ANSWER.id);
    expect(mid.veiled.length).toBeGreaterThan(0);
    await run(reveal, 6);
    expect(read()).toMatchObject({ phase: 'done', share: 1 });
  });
});
