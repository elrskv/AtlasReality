// The gestures during a links show (spec F002 1.2, clarification 23): «Назад» and Escape end the show instead of
// stepping back, and a tap on the empty sky (no star, and for a finger no thread) ends it. A click on the star the
// author stands at, among the neighbours of another star, only reframes the camera: the show ends with it. Everything
// else, and everything while no show is on, is the wrapped controls'.
//
// What a click is on is what was under the pointer when it was let go (`mark`), as in `gameControls`: the click acts
// a moment later, when the camera may have moved on.

import type { Journey } from '../journey/journey';
import type { LinksShow } from './linksShow';
import type { Picker } from '../journey/controls';
import type { Controls, PointerKind } from '../input/input';
import type { WayAim } from '../input/wayAim';
import type { KnowledgeId } from '../core/model';

export function showControls(
  inner: Controls,
  show: Pick<LinksShow, 'active' | 'end'>,
  picker: Picker,
  journey: Pick<Journey, 'standingAt' | 'hinted'>,
  aim?: Pick<WayAim, 'at'>,
): Controls {
  /** The mark of the last release: `undefined` — nothing marked, `null` — the empty sky. */
  let marked: KnowledgeId | null | undefined;
  const named = (x: number, y: number, kind: PointerKind): KnowledgeId | null =>
    picker.pick(x, y) ?? (kind === 'touch' ? (aim?.at({ x, y }) ?? null) : null);
  return {
    ...inner,
    back: () => {
      if (!show.active) inner.back();
      else show.end('escape');
    },
    mark: (x, y, kind) => {
      marked = named(x, y, kind);
      inner.mark(x, y, kind);
    },
    tap: (x, y, kind) => {
      // A pen is never marked (`Input` sends its taps straight here): it names what is under it, and a mark a finger
      // left stays. A click uses its mark up; a finger's stays for the double tap.
      const id = kind === 'pen' || marked === undefined ? named(x, y, kind) : marked;
      if (kind === 'mouse') marked = undefined;
      if (show.active && id === null) {
        show.end('empty');
        return;
      }
      // A click flies at once; a pen flies on its second tap, once the star is named.
      const flies = kind === 'mouse' || (kind === 'pen' && journey.hinted.peek() === id);
      inner.tap(x, y, kind);
      // A flight to the star stood at is only a reframing: no standing changes to end the show.
      if (show.active && flies && id === journey.standingAt.peek()) show.end('flight');
    },
    doubleTap: (x, y, kind) => {
      marked = undefined;
      return inner.doubleTap(x, y, kind);
    },
  };
}
