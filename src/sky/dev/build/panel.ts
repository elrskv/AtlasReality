// Probe 030: the corner panel. It names the variant, the tier and the lights, gives links that switch one
// parameter and keep the others, shows the frame time of the loop during the build, and offers the true cost:
// `__cost(frames)` for the finished sky and `__buildCost()` for the whole build, both in the console too.

import { BUILDS, type Variant } from './builds';
import type { Director } from './director';
import type { Rig } from './rig';

/** Frames of the build measured per second of it. */
const FRAMES_PER_SECOND = 60;

function links(name: string, values: readonly string[]): HTMLElement {
  const line = document.createElement('div');
  line.append(`${name}: `);
  for (const value of values) {
    const next = new URLSearchParams(window.location.search);
    next.set(name, value);
    const link = document.createElement('a');
    link.href = `?${next.toString()}`;
    link.textContent = value;
    line.append(link, ' ');
  }
  return line;
}

export class Panel {
  private readonly lines = document.createElement('pre');
  private readonly intervals: number[] = [];
  private frameMs = 0;
  private lastAt: number | null = null;
  private lastShownAt = 0;
  private build = '';
  private cost = '';

  constructor(
    host: HTMLElement,
    private readonly rig: Rig,
    private readonly director: Director,
    private readonly variant: Variant,
    private readonly lights: string,
    private readonly restart: () => void,
  ) {
    const measure = document.createElement('button');
    measure.textContent = 'Измерить построение';
    measure.addEventListener('click', () => {
      void this.measureBuild();
    });
    host.append(
      this.lines,
      links('v', ['a', 'b', 'c', 'd']),
      links('lights', ['now', 'calm']),
      links('tier', ['full', 'simple']),
      measure,
    );
    Object.assign(window, {
      __cost: (frames = 60) => this.measure(frames),
      __buildCost: () => this.measureBuild(),
    });
  }

  /** Call once a frame, `at` the page's clock in ms. */
  tick(at: number): void {
    if (this.lastAt !== null) {
      const interval = at - this.lastAt;
      this.frameMs = this.frameMs === 0 ? interval : this.frameMs + (interval - this.frameMs) * 0.05;
      if (this.director.running) this.intervals.push(interval);
      else if (this.intervals.length > 0) this.summarise();
    }
    this.lastAt = at;
    if (at - this.lastShownAt < 500) return;
    this.lastShownAt = at;
    this.show();
  }

  /** The median cost of `frames` frames of the finished sky, ms. */
  async measure(frames: number): Promise<{ ms: number; precision: string } | null> {
    this.cost = 'измеряю...';
    const result = await this.rig.cost(frames);
    this.cost =
      result === null
        ? 'карта не отвечает'
        : `${result.ms.toFixed(2)} мс (${result.precision}), готовое небо`;
    return result;
  }

  /** The cost of every frame of the build, waiting for the card after each; restarts the build. */
  async measureBuild(): Promise<unknown> {
    this.cost = 'измеряю построение...';
    const frames = Math.ceil(this.director.build.duration * FRAMES_PER_SECOND);
    const result = await this.rig.buildCost(frames, this.restart);
    this.cost =
      result === null
        ? 'карта не отвечает'
        : `построение: медиана ${result.median.toFixed(2)}, p90 ${result.p90.toFixed(2)}, ` +
          `макс ${result.max.toFixed(2)} мс, ${String(result.frames)} кадров (${result.precision})`;
    return result;
  }

  /** The frames of the build that just ended, by the loop's own clock. */
  private summarise(): void {
    const sum = this.intervals.reduce((a, b) => a + b, 0);
    const mean = sum / this.intervals.length;
    const max = Math.max(...this.intervals);
    this.build = `построение (цикл): среднее ${mean.toFixed(1)}, макс ${max.toFixed(1)} мс, ${String(this.intervals.length)} кадров`;
    this.intervals.length = 0;
  }

  private show(): void {
    const { buffer, ratio } = this.rig.sizes;
    const tier = this.rig.options.tier === 'full' ? 'полный (WebGPU)' : 'простой (WebGL 2)';
    this.lines.textContent = [
      `вариант: ${BUILDS[this.variant].name}`,
      `режим: ${tier}, цепочка ${this.rig.kind}`,
      `огни: ${this.lights === 'calm' ? 'спокойные' : 'нынешние'}`,
      `буфер ${buffer}, ratio ${String(ratio)}`,
      `кадр ${this.frameMs.toFixed(1)} мс (цикл), t=${this.director.time.toFixed(2)} с`,
      this.build === '' ? 'построение: ещё не закончилось' : this.build,
      this.cost === '' ? '__cost(60), __buildCost() в консоли' : this.cost,
    ].join('\n');
  }
}
