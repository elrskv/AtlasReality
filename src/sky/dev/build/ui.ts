// Probe 030: what the page shows over the sky: the names of the route stars, the «Ответ» button that appears
// when the build is over, the answer window (placeholder text) and «Ещё раз».

import { Vector3, type PerspectiveCamera } from 'three/webgpu';
import type { Frame } from './builds';
import { ROUTE } from './world';

const PLACEHOLDER =
  'Здесь будет текст ответа. Проба 030 показывает только то, как строится созвездие; ' +
  'ответ ИИ в ней не настоящий.';

function make<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text = '',
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

export class Ui {
  private readonly answer = make('button', 'answer', 'Ответ');
  private readonly window = make('div', 'window');
  private readonly names: readonly HTMLElement[];
  private readonly point = new Vector3();

  constructor(host: HTMLElement, labelHost: HTMLElement, onAgain: () => void) {
    const again = make('button', 'again', 'Ещё раз');
    again.addEventListener('click', onAgain);
    this.answer.addEventListener('click', () => {
      this.window.hidden = false;
    });
    const close = make('button', 'close', 'Закрыть');
    close.addEventListener('click', () => {
      this.window.hidden = true;
    });
    this.window.append(make('h2', 'title', 'Ответ'), make('p', 'text', PLACEHOLDER), close);
    this.window.hidden = true;
    this.answer.hidden = true;
    host.append(again, this.answer, this.window);
    this.names = ROUTE.map((place) => {
      const name = make('div', 'name', place.name);
      labelHost.append(name);
      return name;
    });
  }

  /** The «Ответ» button shows once the build is over; a new build takes the window away. */
  sync(done: boolean): void {
    this.answer.hidden = !done;
    if (!done) this.window.hidden = true;
  }

  /** Put every shown route star's name beside it, as the camera sees the frame. */
  labels(camera: PerspectiveCamera, width: number, height: number, frame: Frame): void {
    this.names.forEach((node, i) => {
      const star = frame.stars[i];
      const shown = star !== undefined && star.mode === 'lit';
      node.style.display = shown ? 'block' : 'none';
      if (!shown) return;
      this.point.set(...star.at).project(camera);
      const x = ((this.point.x + 1) / 2) * width;
      const y = ((1 - this.point.y) / 2) * height;
      node.style.display = this.point.z < 1 ? 'block' : 'none';
      node.style.transform = `translate(${String(x + 12)}px, ${String(y - 8)}px)`;
    });
  }
}
