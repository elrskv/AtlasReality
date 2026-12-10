// The loading screen: while shaders are built and the sky is on its way, when the service is silent,
// when it answers with an error, when the browser cannot draw (spec F001, clarifications 10 and 11), or when
// the renderer failed to start.

import type { ReadonlySignal } from '@preact/signals';
import type { JSX } from 'preact';
import type { BootPhase } from '../game/boot';
import { locale } from './locale';

interface Props {
  readonly phase: ReadonlySignal<BootPhase>;
  readonly problem: ReadonlySignal<string | null>;
}

const LINES: Record<Exclude<BootPhase, 'ready' | 'broken'>, readonly [string, string | null]> = {
  starting: [locale.strings.starting, null],
  offline: [locale.strings.offline, locale.strings.offlineRetry],
  unsupported: [locale.noWebGpu.line, locale.noWebGpu.hint],
  failed: [locale.strings.failed, locale.strings.failedHint],
};

export function BootScreen({ phase, problem }: Props): JSX.Element | null {
  const current = phase.value;
  if (current === 'ready') return null;
  const [line, hint] =
    current === 'broken'
      ? [problem.value ?? locale.strings.broken, locale.strings.offlineRetry]
      : LINES[current];
  return (
    <div class="boot" role="status" aria-live="polite">
      <div class="boot__title">{locale.strings.title}</div>
      <div class={`boot__line boot__line--${current}`}>{line}</div>
      {hint !== null && <div class="boot__hint">{hint}</div>}
    </div>
  );
}
