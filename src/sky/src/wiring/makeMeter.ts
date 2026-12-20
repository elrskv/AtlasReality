// The assembly of the meter panel (`?meter`, `?debug`): what it reads of the frame meter, the fog button and the
// layers' buffers. Like main.ts, no rules of its own.

import type { ReadonlySignal } from '@preact/signals-core';
import type { LayerReadout } from '../engine/platform/canvasSize';
import type { FrameMeter } from '../game/meter/frameStats';
import type { FogSwitch, LayerDensity, MeterModel } from '../ui/meter/Meter';

/** Draw the frames of the meter's «замерить» and say so if the browser cannot. */
function measureNow(meter: FrameMeter): void {
  meter.measure().catch((error: unknown) => {
    console.warn('The frame could not be measured:', error);
  });
}

/** The layers of the frame as the panel tells them: the gas is the back layer, the rest the front. */
export function layerDensities(readouts: readonly LayerReadout[]): readonly LayerDensity[] {
  return readouts.map((one) => ({
    layer: one.name === 'gas' ? 'back' : 'front',
    width: one.width,
    height: one.height,
    density: one.ratio,
  }));
}

/** Whether two readings of the layers are the same, so that the panel redraws only when a buffer changed. */
export function sameLayers(a: readonly LayerDensity[], b: readonly LayerDensity[]): boolean {
  return (
    a.length === b.length &&
    a.every((one, i) => {
      const other = b[i];
      return (
        other !== undefined &&
        one.layer === other.layer &&
        one.width === other.width &&
        one.height === other.height &&
        one.density === other.density
      );
    })
  );
}

/** What the meter panel reads and calls. */
export function meterModel(
  meter: FrameMeter,
  fog: FogSwitch,
  layers: ReadonlySignal<readonly LayerDensity[]>,
): MeterModel {
  return {
    fog,
    layers,
    stats: meter.stats,
    measurement: meter.measurement,
    steady: meter.steady,
    drawn: meter.drawn,
    firstFrame: meter.firstFrame,
    light: meter.light,
    measure: () => {
      measureNow(meter);
    },
    startSteady: () => {
      meter.startSteady();
    },
    toggleLight: () => {
      meter.toggleLight();
    },
  };
}
