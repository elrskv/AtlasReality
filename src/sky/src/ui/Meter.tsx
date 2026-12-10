// The frame meter, shown with `?meter` (spec F001, criteria 9 and 10): running frame times, and a
// measurement on demand that stays true in a hidden tab.

import type { ReadonlySignal } from '@preact/signals';
import type { JSX } from 'preact';
import type { FrameStats, Measurement } from '../game/frameStats';
import type { QualityTier } from '../game/quality';
import { locale } from './locale';

interface Props {
  readonly stats: ReadonlySignal<FrameStats | null>;
  readonly tier: ReadonlySignal<QualityTier | null>;
  readonly measurement: ReadonlySignal<Measurement>;
  readonly measure: () => void;
}

const ms = (value: number): string => `${value.toFixed(1)} ${locale.strings.ms}`;

function MeasurementLine({ measurement }: { readonly measurement: Measurement }): JSX.Element | null {
  if (measurement.state === 'idle') return null;
  if (measurement.state === 'running') return <span>{locale.strings.meterMeasuring}</span>;
  return (
    <span>
      {measurement.frameMs === null
        ? locale.strings.meterNoWait
        : `${locale.strings.meterMeasured} ${ms(measurement.frameMs)}`}
    </span>
  );
}

export function Meter({ stats, tier, measurement, measure }: Props): JSX.Element | null {
  const current = stats.value;
  const currentTier = tier.value;
  if (currentTier === null) return null;
  return (
    <div class="meter">
      <span>{locale.strings.meterTier[currentTier]}</span>
      {current !== null && (
        <span>
          {locale.strings.meterFrame} {ms(current.frameMs)} · {locale.strings.meterCost} {ms(current.costMs)}
        </span>
      )}
      <MeasurementLine measurement={measurement.value} />
      <button type="button" class="meter__button" onClick={measure}>
        {locale.strings.meterMeasure}
      </button>
    </div>
  );
}
