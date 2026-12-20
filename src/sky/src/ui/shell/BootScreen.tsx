// The loading screen: while shaders are built and the sky is on its way, when the service is silent,
// when it answers with an error, and when the sky cannot draw (spec F001 1.2, clarifications 10, 11 and 12):
// WebGPU did not start on the PC (a link to the simple mode), the simple mode got no WebGL 2 (no link), the
// video card was lost («Перезагрузить»), or the renderer failed to start.

import type { ReadonlySignal } from '@preact/signals';
import type { JSX } from 'preact';
import type { BootPhase } from '../../game/core/boot';
import { locale } from '../locales/locale';

interface Props {
  readonly phase: ReadonlySignal<BootPhase>;
  readonly problem: ReadonlySignal<string | null>;
  /** The same page in the simple mode: the link of the `gpu-refused` message. */
  readonly simpleHref: string;
  /** Reload the page: the button of the `lost` message. */
  readonly reload: () => void;
}

const LINES: Record<Exclude<BootPhase, 'ready' | 'broken'>, readonly [string, string | null]> = {
  starting: [locale.strings.starting, null],
  offline: [locale.strings.offline, locale.strings.offlineRetry],
  'gpu-refused': [locale.noGpu.refused, null],
  'no-3d': [locale.noGpu.no3d, locale.noGpu.no3dHint],
  lost: [locale.noGpu.lost, null],
  failed: [locale.strings.failed, locale.strings.failedHint],
};

/** What follows the line of a message that has an action: a link or a button. */
function Action({ props }: { readonly props: Props }): JSX.Element | null {
  const phase = props.phase.value;
  if (phase === 'gpu-refused') {
    return (
      <a class="boot__action" href={props.simpleHref}>
        {locale.noGpu.simpleLink}
      </a>
    );
  }
  if (phase === 'lost') {
    return (
      <button type="button" class="boot__action" onClick={props.reload}>
        {locale.noGpu.reload}
      </button>
    );
  }
  return null;
}

export function BootScreen(props: Props): JSX.Element | null {
  const current = props.phase.value;
  if (current === 'ready') return null;
  const [line, hint] =
    current === 'broken'
      ? [props.problem.value ?? locale.strings.broken, locale.strings.offlineRetry]
      : LINES[current];
  return (
    <div class="boot" role="status" aria-live="polite">
      <div class="boot__title">{locale.strings.title}</div>
      <div class={`boot__line boot__line--${current}`}>{line}</div>
      {hint !== null && <div class="boot__hint">{hint}</div>}
      <Action props={props} />
    </div>
  );
}
