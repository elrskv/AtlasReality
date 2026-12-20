// The gestures during a links show (spec F002 1.2, clarification 23): «Назад» and Escape end the show instead of
// stepping back, and a tap on the empty sky (no star, and for a finger no thread) ends it. Everything else, and
// everything while no show is on, is the wrapped controls'.

import type { LinksShow } from './linksShow';
import type { Picker } from '../journey/controls';
import type { Controls } from '../input/input';
import type { WayAim } from '../input/wayAim';

export function showControls(
  inner: Controls,
  show: Pick<LinksShow, 'active' | 'end'>,
  picker: Picker,
  aim?: Pick<WayAim, 'at'>,
): Controls {
  return {
    ...inner,
    back: () => {
      if (!show.active) inner.back();
      else show.end('escape');
    },
    tap: (x, y, kind) => {
      const named = picker.pick(x, y) ?? (kind === 'touch' ? (aim?.at({ x, y }) ?? null) : null);
      if (show.active && named === null) show.end('empty');
      else inner.tap(x, y, kind);
    },
  };
}
