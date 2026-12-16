// The game's own cursor over the sky (game design, §46): a crosshair that closes when the pointer is on a
// way. The system cursor is hidden over the canvas only (`hover.css`); on a touch screen nothing is shown.
// The crosshair follows the pointer by writing its style directly: a pointer move costs no re-render.

import './hover.css';
import type { ReadonlySignal } from '@preact/signals';
import type { JSX } from 'preact';
import { useEffect, useRef } from 'preact/hooks';

interface Props {
  readonly canvas: HTMLElement;
  /** The pointer is on a way: the crosshair closes. */
  readonly closed: ReadonlySignal<boolean>;
}

export function Reticle({ canvas, closed }: Props): JSX.Element {
  const element = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const abort = new AbortController();
    const show = (e: PointerEvent): void => {
      const reticle = element.current;
      if (reticle === null) return;
      if (e.pointerType === 'touch') {
        reticle.style.opacity = '0';
        return;
      }
      reticle.style.transform = `translate(${String(e.clientX)}px, ${String(e.clientY)}px)`;
      reticle.style.opacity = '1';
    };
    const hide = (): void => {
      if (element.current !== null) element.current.style.opacity = '0';
    };
    canvas.addEventListener('pointermove', show, { signal: abort.signal });
    canvas.addEventListener('pointerdown', show, { signal: abort.signal });
    canvas.addEventListener('pointerleave', hide, { signal: abort.signal });
    return () => {
      abort.abort();
    };
  }, [canvas]);
  return (
    <div class={closed.value ? 'reticle reticle--closed' : 'reticle'} ref={element} aria-hidden="true">
      <svg viewBox="-20 -20 40 40" width="40" height="40">
        <g class="reticle__ticks">
          <path d="M0 -17V-8M0 8V17M-17 0H-8M8 0H17" />
        </g>
        <circle r="1.6" class="reticle__dot" />
      </svg>
    </div>
  );
}
