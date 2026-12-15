// Probe 029: the three ways of choosing a way on a touch screen (§153).
//   1  a tap on a way names it; a second tap on the same way flies there;
//   2  a strip of way cards at the bottom: a tap lights the way and turns the camera, the second tap flies;
//   3  a tap anywhere picks the way nearest by direction from the current star; a big button flies.
// The flight is faked: the camera glides to the star. Texts are Russian (a dev page).

import { cssColour, FAMILY_COLOURS } from '../../src/game/palette';
import type { KnowledgeId, Way } from '../../src/game/model';
import { wayByDirection, wayUnderTap } from './choose';
import { screenPoint, wayEnd, type Labels, type Point } from './labels';
import { arrival, sideView, START } from './orbit';
import type { Rig } from './rig';
import { CURRENT, starOf, WAY_LIST } from './scene';

export type Scheme = 1 | 2 | 3;

/** How near (CSS pixels) a tap must be to a way's line in scheme 1. */
const TAP_REACH = 26;

const KIND_NAMES: Readonly<Record<string, string>> = {
  concept: 'понятие',
  person: 'персона',
  artifact: 'изделие',
  natural_object: 'природа',
  event: 'событие',
};

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  css: string,
  text = '',
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = css;
  node.textContent = text;
  return node;
}

export class Ways {
  private selected: KnowledgeId | null = null;
  private readonly cards = new Map<KnowledgeId, HTMLElement>();
  private readonly bar = element('div', 'bar');
  private readonly barName = element('div', 'bar-name');

  constructor(
    private readonly rig: Rig,
    private readonly labels: Labels,
    private readonly scheme: Scheme,
    host: HTMLElement,
  ) {
    this.labels.show(new Set([CURRENT]));
    if (scheme === 2) host.append(this.makeStrip());
    if (scheme === 3) host.append(this.makeBar());
  }

  /** A tap (not a drag) on the sky at `x`, `y` CSS pixels. */
  tap(x: number, y: number): void {
    const origin = this.at(CURRENT);
    if (origin === null) return;
    const ends = WAY_LIST.map((way) => this.end(way.to));
    if (this.scheme === 1) {
      const hit = wayUnderTap(origin, { x, y }, ends, TAP_REACH);
      const way = WAY_LIST[hit];
      if (way === undefined) this.choose(null);
      else if (way.to === this.selected) this.fly(way.to);
      else this.choose(way.to);
    } else if (this.scheme === 3) {
      this.choose(WAY_LIST[wayByDirection(origin, { x, y }, ends)]?.to ?? null);
    }
  }

  /** Back to the start: nothing chosen, the camera where it began. */
  reset(): void {
    this.choose(null);
    this.rig.orbit.goTo(START);
  }

  private at(id: KnowledgeId): Point | null {
    const star = starOf(id);
    const { width, height } = this.rig.viewport;
    return star === undefined ? null : screenPoint(this.rig.orbit.camera, star.position, width, height);
  }

  /** The end of the way to `id` on screen, cut in front of the eye when the star is behind it. */
  private end(id: KnowledgeId): Point | null {
    const from = starOf(CURRENT);
    const star = starOf(id);
    const { width, height } = this.rig.viewport;
    if (from === undefined || star === undefined) return null;
    return wayEnd(this.rig.orbit.camera, from.position, star.position, width, height);
  }

  /** Light the way to `id` (or none), name it, and show it where the scheme says. */
  private choose(id: KnowledgeId | null): void {
    this.selected = id;
    this.rig.sky.glow.aim(id);
    this.labels.show(new Set(id === null ? [CURRENT] : [CURRENT, id]));
    this.labels.highlight(id);
    const way = WAY_LIST.find((w) => w.to === id);
    this.barName.textContent = way === undefined ? '' : `${way.name} · ${way.label ?? ''}`;
    this.bar.style.display = way === undefined ? 'none' : 'flex';
    for (const [card, node] of this.cards) {
      node.classList.toggle('on', card === id);
      if (card === id) node.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
    }
  }

  /** The faked flight: the camera glides to the star. */
  private fly(id: KnowledgeId): void {
    const star = starOf(id);
    if (star !== undefined) this.rig.orbit.goTo(arrival(star.position));
  }

  private makeBar(): HTMLElement {
    const go = element('button', 'go', 'Лететь');
    go.addEventListener('click', () => {
      if (this.selected !== null) this.fly(this.selected);
    });
    this.bar.style.display = 'none';
    this.bar.append(this.barName, go);
    return this.bar;
  }

  private makeStrip(): HTMLElement {
    const strip = element('div', 'strip');
    for (const way of WAY_LIST) {
      const card = this.makeCard(way);
      this.cards.set(way.to, card);
      strip.append(card);
    }
    return strip;
  }

  private makeCard(way: Way): HTMLElement {
    const card = element('button', 'card');
    const family = way.family === null ? 'rgb(190 198 217)' : cssColour(FAMILY_COLOURS[way.family]);
    card.style.borderLeftColor = family;
    card.append(
      element('div', 'card-name', way.name),
      element('div', 'card-kind', `${KIND_NAMES[way.kind ?? ''] ?? ''} · ${way.label ?? ''}`),
    );
    card.addEventListener('click', () => {
      if (way.to === this.selected) {
        this.fly(way.to);
        return;
      }
      this.choose(way.to);
      const from = starOf(CURRENT);
      const to = starOf(way.to);
      if (from !== undefined && to !== undefined) this.rig.orbit.goTo(sideView(from.position, to.position));
    });
    return card;
  }
}
