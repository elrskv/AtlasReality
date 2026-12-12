// The meter panel, shown with `?meter` or `?debug` (spec F001, clarification 16, criteria 9 and 10): running
// frame times, «Замер 15 с», «Цена кадра» on demand (true in a hidden tab), what is drawn, the first frame
// and the switch of the star's light. It never writes to the base and never calls `/api`.

import type { ReadonlySignal } from '@preact/signals';
import type { JSX } from 'preact';
import type { Drawn, FrameStats, Measurement, Steady } from '../game/frameStats';
import type { QualityTier } from '../game/quality';
import { locale } from './locale';

/** What the panel reads of the game's meter and calls on it. */
export interface MeterModel {
  readonly stats: ReadonlySignal<FrameStats | null>;
  readonly measurement: ReadonlySignal<Measurement>;
  readonly steady: ReadonlySignal<Steady>;
  readonly drawn: ReadonlySignal<Drawn | null>;
  /** Ms from the start of the page to the first frame; `null` before it. */
  readonly firstFrame: ReadonlySignal<number | null>;
  readonly light: ReadonlySignal<boolean>;
  /** «Цена кадра». */
  readonly measure: () => void;
  /** «Замер 15 с». */
  readonly startSteady: () => void;
  readonly toggleLight: () => void;
}

const strings = locale.strings;
const ms = (value: number): string => `${value.toFixed(1)} ${strings.ms}`;
const NONE = '—';

function CostLine({ measurement }: { readonly measurement: Measurement }): JSX.Element | null {
  if (measurement.state === 'idle') return null;
  if (measurement.state === 'running') return <span>{strings.meterMeasuring}</span>;
  return (
    <span>
      {measurement.frameMs === null
        ? strings.meterNoWait
        : `${strings.meterMeasured} ${ms(measurement.frameMs)}`}
      {measurement.relitMs === null ? '' : ` · ${strings.meterRelit} ${ms(measurement.relitMs)}`}
      {measurement.frameMs !== null && measurement.rough ? ` (${strings.meterRough})` : ''}
    </span>
  );
}

function SteadyLines({ steady }: { readonly steady: Steady }): JSX.Element | null {
  if (steady.state === 'idle') return null;
  if (steady.state === 'running') {
    return (
      <span>
        {strings.meterSteadyWait} {String(steady.secondsLeft)} {strings.seconds}. {strings.meterSteadyHint}
      </span>
    );
  }
  const { result } = steady;
  return (
    <span>
      {strings.meterSteadyDone} {strings.meterMedian} {ms(result.medianMs)} · {strings.meterP90}{' '}
      {ms(result.p90Ms)} · {strings.meterP99} {ms(result.p99Ms)} ({String(result.frames)}{' '}
      {strings.meterFrames})
    </span>
  );
}

function DrawnLine({ drawn }: { readonly drawn: Drawn | null }): JSX.Element | null {
  if (drawn === null) return null;
  const voxels = (side: number | null): string => (side === null ? NONE : `${String(side)}³`);
  return (
    <span>
      {strings.meterDrawn}: {strings.meterStars} {String(drawn.stars)} · {strings.meterSteps}{' '}
      {String(drawn.rayMarchSteps)} · {strings.meterNebula} {voxels(drawn.nebulaVoxels)} ·{' '}
      {strings.meterLightVolume} {voxels(drawn.lightVoxels)}
    </span>
  );
}

export function Meter({
  model,
  tier,
}: {
  readonly model: MeterModel;
  readonly tier: ReadonlySignal<QualityTier | null>;
}): JSX.Element | null {
  const currentTier = tier.value;
  if (currentTier === null) return null;
  const current = model.stats.value;
  const first = model.firstFrame.value;
  return (
    <div class="meter">
      <span>
        {strings.meterTier[currentTier]}
        {first !== null && ` · ${strings.meterFirstFrame} ${(first / 1_000).toFixed(1)} ${strings.seconds}`}
      </span>
      {current !== null && (
        <span>
          {strings.meterFrame} {ms(current.frameMs)} · {strings.meterCost} {ms(current.costMs)}
        </span>
      )}
      <DrawnLine drawn={model.drawn.value} />
      <SteadyLines steady={model.steady.value} />
      <CostLine measurement={model.measurement.value} />
      <div class="meter__buttons">
        <button type="button" class="meter__button" onClick={model.startSteady}>
          {strings.meterSteady}
        </button>
        <button type="button" class="meter__button" onClick={model.measure}>
          {strings.meterMeasure}
        </button>
        <label class="meter__switch">
          <input type="checkbox" checked={model.light.value} onChange={model.toggleLight} />
          {strings.meterLight}
        </label>
      </div>
    </div>
  );
}
