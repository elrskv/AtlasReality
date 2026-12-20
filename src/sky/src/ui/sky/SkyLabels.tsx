// The labels over the sky (spec F001, «Что входит» 5 and 9): the names of the stars the author is among, the
// plate of the star under the cursor, and the large area at each constellation of the whole sky. A
// component draws the text when the labelled thing changes; `LabelPlacer` moves it every frame.

import './hover.css';
import type { ReadonlySignal } from '@preact/signals';
import type { JSX } from 'preact';
import { useEffect, useLayoutEffect } from 'preact/hooks';
import type { AreaLabel, Plate } from '../../game/labels/labels';
import { FAMILY_COLOURS, cssColour } from '../../game/core/palette';
import type { QualityTier } from '../../game/core/quality';
import { LABEL_RULES, LabelKind, type LabelCandidate, type LabelRules } from '../../game/labels/starLabels';
import type { LabelPlacer } from './labelPlacer';
import { locale } from '../locales/locale';

interface Props {
  readonly plate: ReadonlySignal<Plate | null>;
  readonly areas: ReadonlySignal<readonly AreaLabel[]>;
  /** The stars named without the cursor. */
  readonly stars: ReadonlySignal<readonly LabelCandidate[]>;
  /** The mode sets the size of a name and how many ways are named (clarification 12). */
  readonly tier: ReadonlySignal<QualityTier | null>;
  readonly placer: LabelPlacer;
}

function PlateView({ plate, placer }: { readonly plate: Plate; readonly placer: LabelPlacer }): JSX.Element {
  const colour = plate.family === null ? undefined : cssColour(FAMILY_COLOURS[plate.family]);
  return (
    // It repeats what the sky shows by the star, and the name of the star is read where it is: hidden from a reader.
    <div class="plate" ref={placer.bindStar(plate.id)} aria-hidden="true">
      <span class="plate__name">{plate.name}</span>
      {plate.caption !== null && (
        <span class="plate__caption" style={colour === undefined ? undefined : { color: colour }}>
          {plate.caption}
        </span>
      )}
      {plate.area !== null && <span class="plate__area">{locale.largeAreas[plate.area]}</span>}
      {plate.aiMade && <span class="plate__mark">{locale.strings.wayAiMade}</span>}
      {plate.confirmed && <span class="plate__mark">{locale.strings.wayConfirmedLabel}</span>}
    </div>
  );
}

/** The names of the stars; the star under the cursor is named by its plate instead. */
function starNames(
  stars: readonly LabelCandidate[],
  rules: LabelRules,
  placer: LabelPlacer,
): (JSX.Element | null)[] {
  return stars.map((star) => {
    if (star.kind === LabelKind.Named) return null;
    const current = star.kind === LabelKind.Current;
    return (
      <div
        class={current ? 'star-label star-label--current' : 'star-label'}
        key={star.id}
        ref={placer.bindStar(star.id)}
        style={{ fontSize: `${String(current ? rules.currentPx : rules.fontPx)}px` }}
        aria-hidden="true"
      >
        {star.confirmed === true && <span class="star-label__mark">{locale.strings.wayConfirmedMark} </span>}
        {star.name}
        {star.note !== undefined && <span class="star-label__note">{star.note}</span>}
      </div>
    );
  });
}

export function SkyLabels({ plate, areas, stars, tier, placer }: Props): JSX.Element {
  const current = plate.value;
  const set = stars.value;
  const rules = LABEL_RULES[tier.value ?? 'full'];
  // After the elements are drawn and before the frame: the layout takes the set and measures its elements.
  useLayoutEffect(() => {
    placer.setStars(set, rules);
  }, [placer, set, rules, current]);
  useEffect(() => {
    const measure = (): void => {
      placer.measure();
    };
    window.addEventListener('resize', measure);
    return () => {
      window.removeEventListener('resize', measure);
    };
  }, [placer]);
  return (
    <>
      {areas.value.map((label) => (
        <div class="area-label" key={label.questionId} ref={placer.bind(label.position)}>
          {locale.largeAreas[label.area]}
        </div>
      ))}
      {starNames(set, rules, placer)}
      {current !== null && <PlateView key={current.id} plate={current} placer={placer} />}
    </>
  );
}
