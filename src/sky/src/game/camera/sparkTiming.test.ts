import { describe, expect, it } from 'vitest';
import { FLIGHT_SECONDS, Spark } from './spark';

const frames = (spark: Spark, seconds: number): (number | null)[] => {
  const arrived: (number | null)[] = [];
  for (let t = 0; t < seconds - 1e-9; t += 0.25) arrived.push(spark.update(0.25));
  return arrived;
};

describe('Spark: a run with its own time', () => {
  it('takes the usual time when none is given', () => {
    const spark = new Spark();
    spark.start([0, 0, 0], [10, 0, 0], 5);
    expect(frames(spark, FLIGHT_SECONDS - 0.25).every((star) => star === null)).toBe(true);
    expect(spark.flying).toBe(true);
    expect(spark.update(0.25)).toBe(5);
    expect(spark.flying).toBe(false);
  });

  it('arrives in the time it was given, and is half way at half of it', () => {
    const spark = new Spark();
    spark.start([0, 0, 0], [100, 0, 0], 5, 0.5);
    spark.update(0.25);
    expect(spark.at.x).toBeCloseTo(50);
    expect(spark.update(0.25)).toBe(5);
    expect(spark.at.x).toBeCloseTo(100);
  });

  it('never divides by a zero time', () => {
    const spark = new Spark();
    spark.start([0, 0, 0], [100, 0, 0], 5, 0);
    expect(spark.update(1)).toBe(5);
    expect(spark.at.x).toBeCloseTo(100);
  });
});

describe('Spark.ended', () => {
  const settled = (promise: Promise<void>): { done: boolean } => {
    const state = { done: false };
    void promise.then(() => {
      state.done = true;
    });
    return state;
  };
  const flush = async (): Promise<void> => {
    for (let i = 0; i < 4; i++) await Promise.resolve();
  };

  it('is settled at once when no run is under way', async () => {
    const spark = new Spark();
    const ended = settled(spark.ended());
    await flush();
    expect(ended.done).toBe(true);
  });

  it('settles when the run arrives, not before', async () => {
    const spark = new Spark();
    spark.start([0, 0, 0], [10, 0, 0], 5, 1);
    const ended = settled(spark.ended());
    spark.update(0.5);
    await flush();
    expect(ended.done).toBe(false);
    spark.update(0.5);
    await flush();
    expect(ended.done).toBe(true);
  });

  it('settles when another run cuts it short, when the spark is placed and when it is hidden', async () => {
    for (const end of [
      (spark: Spark) => spark.start([0, 0, 0], [1, 0, 0], 6),
      (spark: Spark) => {
        spark.place([3, 3, 3]);
      },
      (spark: Spark) => {
        spark.hide();
      },
    ]) {
      const spark = new Spark();
      spark.start([0, 0, 0], [10, 0, 0], 5, 1);
      const ended = settled(spark.ended());
      end(spark);
      await flush();
      expect(ended.done).toBe(true);
    }
  });
});
