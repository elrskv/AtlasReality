// How the sky starts: the graphics get ready and the author's sky is loaded, in parallel.
// Spec F001, clarifications 10 and 11: no service — «атлас не отвечает», retried every 5 seconds;
// no WebGL 2 — the sky says it cannot draw. Beyond the spec (assistant's choice, tasks «Что всплыло»):
// a service that answers with an error is told apart from a silent one, and a renderer that fails to
// start ends on its own screen instead of loading for ever.

import { computed, signal, type ReadonlySignal } from '@preact/signals-core';
import type { SkySnapshot } from './model';
import type { AtlasApi, Clock } from './ports';
import type { QualityTier } from './quality';
import type { Failure } from './result';

/** How long to wait before asking the service again. */
export const SKY_RETRY_MS = 5_000;

export type BootPhase =
  /** Shaders are being built or the sky is on its way: the loading screen. */
  | 'starting'
  /** The browser cannot draw 3D. */
  | 'unsupported'
  /** The renderer could not start. Final. */
  | 'failed'
  /** The service does not answer; the sky asks again. */
  | 'offline'
  /** The service answered with an error; its text is in `problem`, and the sky asks again. */
  | 'broken'
  /** Everything is ready: the sky is shown. */
  | 'ready';

type GraphicsStatus = 'pending' | 'unsupported' | 'failed' | 'ready';
type SkyStatus = 'pending' | 'failing' | 'loaded';

export class Boot {
  private readonly graphicsStatus = signal<GraphicsStatus>('pending');
  private readonly skyStatus = signal<SkyStatus>('pending');
  private readonly lastFailure = signal<Failure | null>(null);
  private readonly snapshot = signal<SkySnapshot | null>(null);
  private readonly tierSignal = signal<QualityTier | null>(null);
  private stopped = false;

  readonly phase: ReadonlySignal<BootPhase> = computed(() => {
    const graphics = this.graphicsStatus.value;
    if (graphics === 'unsupported' || graphics === 'failed') return graphics;
    if (this.skyStatus.value === 'failing') {
      return this.lastFailure.value?.kind === 'service' ? 'broken' : 'offline';
    }
    return graphics === 'ready' && this.skyStatus.value === 'loaded' ? 'ready' : 'starting';
  });

  /** The service's text when the phase is `broken`. */
  readonly problem: ReadonlySignal<string | null> = computed(() => this.lastFailure.value?.message ?? null);

  /** The author's sky once it has loaded. */
  readonly sky: ReadonlySignal<SkySnapshot | null> = this.snapshot;

  /** The quality tier the engine draws with, once it runs. */
  readonly tier: ReadonlySignal<QualityTier | null> = this.tierSignal;

  constructor(
    private readonly api: AtlasApi,
    private readonly clock: Clock,
  ) {}

  /** The engine is running and draws with `tier`. */
  graphicsReady(tier: QualityTier): void {
    this.tierSignal.value = tier;
    this.graphicsStatus.value = 'ready';
  }

  /** The browser cannot draw the sky. Stops asking for it. */
  graphicsUnsupported(): void {
    this.graphicsStatus.value = 'unsupported';
    this.stop();
  }

  /** The renderer failed to start. Stops asking for the sky. */
  graphicsFailed(): void {
    this.graphicsStatus.value = 'failed';
    this.stop();
  }

  /** Load the author's sky, asking again every {@link SKY_RETRY_MS} until it comes or boot stops. */
  async loadSky(): Promise<void> {
    while (!this.isStopped()) {
      const result = await this.api.sky();
      // stop() may have been called while the request was on its way.
      if (this.isStopped()) return;
      if (result.ok) {
        this.snapshot.value = result.value;
        this.lastFailure.value = null;
        this.skyStatus.value = 'loaded';
        return;
      }
      this.lastFailure.value = result.error;
      this.skyStatus.value = 'failing';
      await this.clock.wait(SKY_RETRY_MS);
    }
  }

  /** Stop asking (the page is going away, the sky cannot be drawn, or a test is over). */
  stop(): void {
    this.stopped = true;
  }

  private isStopped(): boolean {
    return this.stopped;
  }
}
