// The waits of the search for a card (spec F002, clarification 5): by the clock and the visibility of the page,
// never by frames. Pure of the state machine; `cardWriting.ts` decides what to do after each.

import type { Clock, PageSight } from '../core/ports';

/** Resolves when the page is visible: at once, or at its next return. */
export function untilVisible(sight: PageSight): Promise<void> {
  if (sight.visible()) return Promise.resolve();
  return new Promise<void>((resolve) => {
    const stop = sight.onChange(() => {
      if (!sight.visible()) return;
      stop();
      resolve();
    });
  });
}

/**
 * Rests `ms` and, if the page was hidden when it ran out (or hidden meanwhile), until the page is back.
 * A return to the page while the rest is still running ends it at once: one read on return.
 */
export function rest(sight: PageSight, clock: Clock, ms: number): Promise<void> {
  return new Promise<void>((resolve) => {
    let hidden = !sight.visible();
    let finished = false;
    let stop = (): void => undefined;
    const finish = (): void => {
      if (finished) return;
      finished = true;
      stop();
      resolve();
    };
    stop = sight.onChange(() => {
      if (!sight.visible()) hidden = true;
      else if (hidden) finish();
    });
    void clock.wait(ms).then(() => {
      if (sight.visible()) finish();
      else hidden = true;
    });
  });
}

/** Awaits `work` and tells whether the page was left and came back meanwhile (a read in flight is then old). */
export async function listening<T>(
  sight: PageSight,
  work: Promise<T>,
): Promise<{ readonly value: T; readonly returned: boolean }> {
  let hidden = !sight.visible();
  let returned = false;
  const stop = sight.onChange(() => {
    if (!sight.visible()) hidden = true;
    else if (hidden) returned = true;
  });
  try {
    const value = await work;
    return { value, returned };
  } finally {
    stop();
  }
}
