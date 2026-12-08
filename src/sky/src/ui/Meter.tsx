// The frame meter, shown with `?meter` (spec F001, criteria 9 and 10).

import type { ReadonlySignal } from '@preact/signals';
import type { JSX } from 'preact';
import type { FrameStats } from '../game/frameStats';
import type { QualityTier } from '../game/quality';
import { STRINGS } from './strings';

interface Props {
  readonly stats: ReadonlySignal<FrameStats | null>;
  readonly tier: ReadonlySignal<QualityTier | null>;
}

const ms = (value: number): string => `${value.toFixed(1)} ${STRINGS.ms}`;

export function Meter({ stats, tier }: Props): JSX.Element | null {
  const current = stats.value;
  const currentTier = tier.value;
  if (current === null || currentTier === null) return null;
  return (
    <div class="meter" aria-hidden="true">
      <span>{STRINGS.meterTier[currentTier]}</span>
      <span>
        {STRINGS.meterFrame} {ms(current.frameMs)}
      </span>
      <span>
        {STRINGS.meterCost} {ms(current.costMs)}
      </span>
    </div>
  );
}
