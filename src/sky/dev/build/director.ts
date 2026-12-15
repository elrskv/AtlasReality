// Probe 030: the clock of the build. It runs a `Build` from its start; a tap or a key skips to the end, and
// «Ещё раз» starts it over under a new run number (so every star kindles again).

import type { Build, Frame } from './builds';

export class Director {
  /** Which run of the build this is; the sky gives every run its own star numbers. */
  run = 0;
  private seconds = 0;
  private held = false;
  private ended: { readonly aspect: number; readonly frame: Frame } | null = null;

  constructor(readonly build: Build) {}

  get running(): boolean {
    return this.seconds < this.build.duration;
  }

  get time(): number {
    return this.seconds;
  }

  /** Move the clock by `seconds` and give the frame it now stands at. */
  update(seconds: number, aspect: number): Frame {
    if (this.running && !this.held) this.seconds = Math.min(this.build.duration, this.seconds + seconds);
    return this.running ? this.build.at(this.seconds, aspect) : this.end(aspect);
  }

  /** Jump to the end of the build; stars that had not kindled yet burn without the flash. */
  skip(): void {
    this.held = false;
    this.seconds = this.build.duration;
  }

  /** Begin again. */
  restart(): void {
    this.run += 1;
    this.held = false;
    this.seconds = 0;
  }

  /** Jump to `seconds` into the build and stay there (for looking at one moment of it); `null` lets it run on. */
  seek(seconds: number | null): void {
    this.held = seconds !== null;
    if (seconds !== null) this.seconds = Math.min(Math.max(seconds, 0), this.build.duration);
  }

  /** The finished constellation; the same object while the screen's shape stays. */
  end(aspect: number): Frame {
    if (this.ended?.aspect !== aspect) {
      this.ended = { aspect, frame: { ...this.build.at(this.build.duration, aspect), kindle: false } };
    }
    return this.ended.frame;
  }
}
