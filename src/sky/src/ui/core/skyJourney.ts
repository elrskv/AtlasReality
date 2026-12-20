// The journey as every window sees it (tasks T21, T24, T35): what they read and which actions they call. It sits
// in core so that the card, the top bar and the model of the windows share it without the card importing that
// model (TD-55).

import type { Journey } from '../../game/journey/journey';

/** What these windows read from the journey and which of its actions they call. */
export type SkyJourney = Pick<
  Journey,
  | 'standingAt'
  | 'standingName'
  | 'knowledge'
  | 'ways'
  | 'nextStep'
  | 'mode'
  | 'back'
  | 'flyTo'
  | 'flyFromCard'
  | 'standingArea'
  | 'openCard'
  | 'closeCard'
  | 'setMode'
  | 'moreWays'
>;
