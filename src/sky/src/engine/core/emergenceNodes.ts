// The shader side of a star or thread coming out of the fog (F001 1.4, clarification 27): one number, 0-1,
// from the sky's clock and the moment the buffers carry. Stars use it to grow and fade in; threads, to run
// out from their first end. A moment of `NO_EMERGE` is long past: the share is 1 and nothing shows.

import { smoothstep } from 'three/tsl';
import type { Node } from 'three/webgpu';

/** How much of its way out of the fog a thing is at sky time `now`, which began at `at`: 0 before, 1 after `seconds`. */
export function emergeShare(now: Node<'float'>, at: Node<'float'>, seconds: number): Node<'float'> {
  return smoothstep(0, seconds, now.sub(at));
}
