import { describe, expect, it } from 'vitest';
import { FENCE_LIMIT_MS, fenceWaiter, type FenceSource } from './glWait';

const SIGNALED = 0x911a;
const SATISFIED = 0x911c;
const TIMEOUT = 0x911b;
const FAILED = 0x911d;

/** A context whose fence answers `answers` in turn, then the last one for ever. */
function fenceGl(
  answers: number[],
): FenceSource<object> & { deleted: number; flushed: number; asked: number } {
  const gl = {
    SYNC_GPU_COMMANDS_COMPLETE: 0x9117,
    ALREADY_SIGNALED: SIGNALED,
    CONDITION_SATISFIED: SATISFIED,
    TIMEOUT_EXPIRED: TIMEOUT,
    WAIT_FAILED: FAILED,
    deleted: 0,
    flushed: 0,
    asked: 0,
    fenceSync: () => ({}),
    flush: () => {
      gl.flushed++;
    },
    clientWaitSync: () => {
      const answer = answers[Math.min(gl.asked, answers.length - 1)] ?? FAILED;
      gl.asked++;
      return answer;
    },
    deleteSync: () => {
      gl.deleted++;
    },
  };
  return gl;
}

/** A clock that moves 4 ms on every poll: the timer runs at once. */
function fakeTime(): { now: () => number; later: (run: () => void) => void } {
  let t = 0;
  return {
    now: () => t,
    later: (run) => {
      t += 4;
      queueMicrotask(run);
    },
  };
}

describe('waiting for the video card on WebGL 2 without time queries (T51)', () => {
  it('waits until the fence of the frame is signalled, flushing it first, and frees it', async () => {
    const gl = fenceGl([TIMEOUT, TIMEOUT, SATISFIED]);
    expect(await fenceWaiter(gl, fakeTime())()).toBe(true);
    expect(gl.asked).toBe(3);
    expect(gl.flushed).toBe(1);
    expect(gl.deleted).toBe(1);
  });

  it('is done at once when the card had finished already', async () => {
    const gl = fenceGl([SIGNALED]);
    expect(await fenceWaiter(gl, fakeTime())()).toBe(true);
    expect(gl.asked).toBe(1);
  });

  it(`gives up after ${String(FENCE_LIMIT_MS)} ms, and on a failed wait`, async () => {
    const slow = fenceGl([TIMEOUT]);
    expect(await fenceWaiter(slow, fakeTime())()).toBe(false);
    expect(slow.asked).toBeGreaterThan(FENCE_LIMIT_MS / 4 - 2);
    expect(slow.deleted).toBe(1);
    const broken = fenceGl([FAILED]);
    expect(await fenceWaiter(broken, fakeTime())()).toBe(false);
    expect(broken.deleted).toBe(1);
  });
});
