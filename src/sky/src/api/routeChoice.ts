// The remembered route, kept in the tab's session storage so that a reload keeps «Дальше по маршруту» (spec
// F001, clarification 20). The rules live in the game (`game/routeChoice.ts`); this module only keeps the
// record and reads it back without trusting what it finds. Storage may be missing or full: then nothing is
// kept. A dry page keeps its record apart, because the questions of a dry run are not the service's.

import type { RememberedRoute, RouteStore } from '../game/sky/routeChoice';
import type { SessionStorageLike } from './pending';

const KEY = 'atlas.route.v1';

const record = (value: unknown): Record<string, unknown> | null =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value))
    : null;

/** The record as read back: anything that is not exactly a remembered route is ignored. */
function parse(text: string | null): RememberedRoute | null {
  if (text === null) return null;
  try {
    const found = record(JSON.parse(text));
    if (found === null) return null;
    const questionId = found['questionId'];
    const step = found['step'];
    if (typeof questionId !== 'number' || !Number.isSafeInteger(questionId) || questionId < 1) return null;
    if (typeof step !== 'number' || !Number.isSafeInteger(step) || step < 0) return null;
    return { questionId, step };
  } catch {
    return null;
  }
}

/** The record of the page; `dryRun`: a dry page keeps its record apart. */
export function sessionRouteChoice(storage: SessionStorageLike, dryRun = false): RouteStore {
  const key = dryRun ? `${KEY}.dry` : KEY;
  const drop = (): void => {
    try {
      storage.removeItem(key);
    } catch {
      // Nothing to remove from a storage that cannot be reached.
    }
  };
  return {
    load: () => {
      try {
        return parse(storage.getItem(key));
      } catch {
        return null;
      }
    },
    save: ({ questionId, step }) => {
      try {
        storage.setItem(key, JSON.stringify({ questionId, step }));
      } catch {
        // Not kept (a full storage leaves the old record in place): drop it, so that a reload never brings
        // back a route older than this one.
        drop();
      }
    },
    clear: drop,
  };
}
