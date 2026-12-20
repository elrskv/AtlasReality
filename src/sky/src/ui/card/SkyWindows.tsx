// What the windows of the journey read and call (tasks T21, T24, T35): the model they share and the card,
// which stands apart from the rest because it lies above them all.

import type { ReadonlySignal } from '@preact/signals';
import type { JSX } from 'preact';
import type { CardState } from '../../game/card/cardViews';
import type { Journey } from '../../game/journey/journey';
import type { KnowledgeId } from '../../game/core/model';
import { CardWindow, type CardDeps } from './CardWindow';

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

export interface SkyWindowsModel {
  readonly journey: SkyJourney;
  /** What the card window shows. */
  readonly card: ReadonlySignal<CardState>;
  /** The name of a star on the sky, if it is there. */
  readonly starName: (id: KnowledgeId) => string | undefined;
  /** «⌖»: the camera back to the view of the star. */
  readonly resetView: () => void;
  /** What the window needs to write a card. */
  readonly cardDeps: CardDeps;
}

export function SkyCard({ model }: { readonly model: SkyWindowsModel }): JSX.Element {
  return <CardWindow state={model.card.value} journey={model.journey} cardDeps={model.cardDeps} />;
}
