// The labels over the sky (spec F001, «Что входит» 5 and 9): the plate of the star under the cursor, and
// the large area at each constellation of the whole sky. A component draws the text when the labelled
// thing changes; `LabelPlacer` moves it every frame.

import './hover.css';
import type { ReadonlySignal } from '@preact/signals';
import type { JSX } from 'preact';
import type { AreaLabel, Plate } from '../game/labels';
import { FAMILY_COLOURS, cssColour } from '../game/palette';
import type { LabelPlacer } from './labelPlacer';
import { LARGE_AREA_NAMES } from './strings';

interface Props {
  readonly plate: ReadonlySignal<Plate | null>;
  readonly areas: ReadonlySignal<readonly AreaLabel[]>;
  readonly placer: LabelPlacer;
}

function PlateView({ plate, placer }: { readonly plate: Plate; readonly placer: LabelPlacer }): JSX.Element {
  const colour = plate.family === null ? undefined : cssColour(FAMILY_COLOURS[plate.family]);
  return (
    // It repeats what the sky shows by the star, and the name of the star is read where it is: hidden from a reader.
    <div class="plate" ref={placer.bind(plate.position, 'beside')} aria-hidden="true">
      <span class="plate__name">{plate.name}</span>
      {plate.caption !== null && (
        <span class="plate__caption" style={colour === undefined ? undefined : { color: colour }}>
          {plate.caption}
        </span>
      )}
      {plate.area !== null && <span class="plate__area">{LARGE_AREA_NAMES[plate.area]}</span>}
    </div>
  );
}

export function SkyLabels({ plate, areas, placer }: Props): JSX.Element {
  const current = plate.value;
  return (
    <>
      {areas.value.map((label) => (
        <div class="area-label" key={label.questionId} ref={placer.bind(label.position, 'above')}>
          {LARGE_AREA_NAMES[label.area]}
        </div>
      ))}
      {current !== null && <PlateView key={current.id} plate={current} placer={placer} />}
    </>
  );
}
