// The stage of the order before 1.4: the answer is laid on the sky and its window opens at once, with no fog and
// no reveal. Asking accepts the old `Constellations` port through this until the assembly of 1.4 (T77) gives
// it the real stage; then this file and the old port go.

import { signal } from '@preact/signals-core';
import type { AnswerStage, Constellations } from './asking';

export function openingAtOnce(sky: Constellations): AnswerStage {
  return {
    opensAtOnce: true,
    ready: signal(false),
    revealing: signal(false),
    waiting: () => undefined,
    received: () => undefined,
    failed: () => undefined,
    laid: (snapshot, questionId) => {
      sky.layRoute(snapshot, questionId);
      return Promise.resolve();
    },
    restore: () => Promise.resolve(null),
  };
}
