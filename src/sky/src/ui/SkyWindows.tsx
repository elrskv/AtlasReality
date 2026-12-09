// The windows of the sky that belong to the journey: the top line, the buttons at the star and the card
// (tasks T21, T24, T35). One model and one component, so that the mount adds a single line.

import type { ReadonlySignal } from '@preact/signals';
import type { JSX } from 'preact';
import type { CardState } from '../game/cardViews';
import type { Journey } from '../game/journey';
import type { KnowledgeId } from '../game/model';
import { CardWindow } from './CardWindow';
import { TopBar } from './TopBar';
import { WaysButtons } from './WaysButtons';

/** What these windows read from the journey and which of its actions they call. */
export type SkyJourney = Pick<
  Journey,
  | 'standingAt'
  | 'cameFrom'
  | 'knowledge'
  | 'ways'
  | 'nextStep'
  | 'mode'
  | 'back'
  | 'flyTo'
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
}

export function SkyWindows({ model }: { readonly model: SkyWindowsModel }): JSX.Element {
  return (
    <>
      <TopBar journey={model.journey} resetView={model.resetView} />
      <WaysButtons model={model} />
      <CardWindow state={model.card.value} journey={model.journey} />
    </>
  );
}
