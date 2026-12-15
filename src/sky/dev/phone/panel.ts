// Probe 029: the corner panel. It names the variant and the sizes drawn, shows the running frame time, and
// gives `__cost(frames)` to the console: the median frame cost with a wait for the card, as the meter does.

import type { Rig } from './rig';

const VARIANT_NAMES: Readonly<Record<string, string>> = {
  a: 'a: whole frame at min(dpr, 1.25)',
  b: 'b: whole frame at full dpr',
  c: 'c: far layer 1.25 + near layer full dpr',
  d: 'd: c + light disc stars',
};

/** Weight of a new frame in the running average of the frame time. */
const SMOOTHING = 0.05;

export class Panel {
  private readonly lines = document.createElement('pre');
  private frameMs = 0;
  private lastAt: number | null = null;
  private lastShownAt = 0;
  private cost = '';

  constructor(
    host: HTMLElement,
    private readonly rig: Rig,
    private readonly ways: number,
  ) {
    host.append(this.lines);
    Object.assign(window, { __cost: (frames = 60) => this.measure(frames) });
  }

  /** Call once a frame, `at` the page's clock in ms. */
  tick(at: number): void {
    if (this.lastAt !== null) {
      const interval = at - this.lastAt;
      this.frameMs = this.frameMs === 0 ? interval : this.frameMs + (interval - this.frameMs) * SMOOTHING;
    }
    this.lastAt = at;
    if (at - this.lastShownAt < 500) return;
    this.lastShownAt = at;
    this.show();
  }

  /** The median cost of `frames` frames, ms; also written into the panel. */
  async measure(frames: number): Promise<{ ms: number; precision: string } | null> {
    this.cost = 'measuring...';
    const result = await this.rig.cost(frames);
    this.cost =
      result === null ? 'cannot wait for the card' : `${result.ms.toFixed(2)} ms (${result.precision})`;
    return result;
  }

  private show(): void {
    const { variant, dpr } = this.rig.options;
    const { buffer, far } = this.rig.sizes;
    const { near, far: farRatio } = this.rig.ratios;
    this.lines.textContent = [
      `stars=${VARIANT_NAMES[variant] ?? variant}`,
      `ways=${this.ways === 0 ? 'none' : String(this.ways)}  chain=${this.rig.kind}`,
      `dpr=${String(dpr)}  ratio near=${String(near)} far=${String(farRatio)}`,
      `buffer ${buffer}  far target ${far}`,
      `frame ${this.frameMs.toFixed(1)} ms (loop)`,
      this.cost === '' ? '__cost(60) in console' : `cost ${this.cost}`,
    ].join('\n');
  }
}
