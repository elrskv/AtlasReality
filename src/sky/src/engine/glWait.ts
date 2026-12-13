// Waiting until the video card has finished a frame on WebGL 2 where the context has no time queries
// (plan F001 1.2, «Замер в простом режиме», task T51): a fence after the frame, asked without blocking by a
// timer until it is signalled. The timer's step adds a few milliseconds, so the meter calls such a cost
// rough («грубо»). An iPhone's Safari has no `EXT_disjoint_timer_query_webgl2`.

/** What the wait uses of the context, over its fence `S`: the browser's own `WebGL2RenderingContext` is one. */
export interface FenceSource<S = WebGLSync> {
  readonly SYNC_GPU_COMMANDS_COMPLETE: number;
  readonly ALREADY_SIGNALED: number;
  readonly CONDITION_SATISFIED: number;
  readonly WAIT_FAILED: number;
  fenceSync(condition: number, flags: number): S | null;
  flush(): void;
  clientWaitSync(sync: S, flags: number, timeout: number): number;
  deleteSync(sync: S | null): void;
}

/** The page's clock, and a way to run something a moment later. */
export interface WaitTime {
  now(): number;
  later(run: () => void): void;
}

/** The longest wait for one frame, ms: past it the card is not answering and the meter gives no number. */
export const FENCE_LIMIT_MS = 1000;

const BROWSER_TIME: WaitTime = {
  now: () => performance.now(),
  later: (run) => {
    setTimeout(run, 0);
  },
};

/** A wait for the frame just drawn: `true` once the card has finished it, `false` past the limit or on failure. */
export function fenceWaiter<S>(gl: FenceSource<S>, time: WaitTime = BROWSER_TIME): () => Promise<boolean> {
  return () => {
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (sync === null) return Promise.resolve(false);
    gl.flush();
    const until = time.now() + FENCE_LIMIT_MS;
    return new Promise<boolean>((resolve) => {
      const finish = (done: boolean): void => {
        gl.deleteSync(sync);
        resolve(done);
      };
      const ask = (): void => {
        const answer = gl.clientWaitSync(sync, 0, 0);
        if (answer === gl.ALREADY_SIGNALED || answer === gl.CONDITION_SATISFIED) finish(true);
        else if (answer === gl.WAIT_FAILED || time.now() >= until) finish(false);
        else time.later(ask);
      };
      ask();
    });
  };
}
