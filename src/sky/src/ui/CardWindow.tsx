// The card window (task T24): a modal over the sky for the star whose card the author asked for. It shows
// the description or, where there is no card, the start of the article; the links in the colour of their
// family; the areas that are knowledge as buttons. Opening it never flies anywhere (spec F001, «Поведение»).

import type { JSX } from 'preact';
import { useCallback, useEffect, useRef } from 'preact/hooks';
import type { CardState } from '../game/cardViews';
import type { KnowledgeId, KnowledgeView, Way } from '../game/model';
import { cssColour, FAMILY_COLOURS } from '../game/palette';
import type { SkyJourney } from './SkyWindows';
import { LARGE_AREA_NAMES, STRINGS, VERIFICATION_MARKS } from './strings';
import './card.css';

const FOCUSABLE = 'button:not([disabled])';

/** Escape closes; Tab stays inside the window; focus goes into it and returns where it was. */
function useModal(root: { current: HTMLElement | null }, close: () => void): void {
  useEffect(() => {
    const before = document.activeElement;
    root.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
        return;
      }
      const inside = root.current;
      if (event.key !== 'Tab' || inside === null) return;
      const items = [...inside.querySelectorAll<HTMLElement>(FOCUSABLE)];
      const first = items[0];
      const last = items.at(-1);
      if (first === undefined || last === undefined) return;
      const edge = event.shiftKey ? first : last;
      if (document.activeElement === edge || !inside.contains(document.activeElement)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      if (before instanceof HTMLElement) before.focus();
    };
  }, [root, close]);
}

interface Fly {
  readonly fly: (to: KnowledgeId) => void;
}

function Links({ links, fly }: Fly & { readonly links: readonly Way[] }): JSX.Element {
  return (
    <section class="card__section">
      <h3 class="card__heading">{STRINGS.cardLinks}</h3>
      <ul class="card__list">
        {links.map((link) => (
          <li key={link.to}>
            <button
              type="button"
              class="card__link"
              style={`--family: ${link.family === null ? 'var(--ink-dim)' : cssColour(FAMILY_COLOURS[link.family])}`}
              onClick={() => {
                fly(link.to);
              }}
            >
              <span class="card__link-name">{link.name}</span>
              {link.label !== null && <span class="card__link-label">{link.label}</span>}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Areas({ areas, fly }: Fly & { readonly areas: KnowledgeView['areaNodes'] }): JSX.Element {
  return (
    <section class="card__section">
      <h3 class="card__heading">{STRINGS.cardAreas}</h3>
      <ul class="card__list card__list--areas">
        {areas.map((area) => (
          <li key={area.id}>
            <button
              type="button"
              class="card__area"
              onClick={() => {
                fly(area.id);
              }}
            >
              {area.name}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Text({ view }: { readonly view: KnowledgeView }): JSX.Element {
  const { card } = view;
  if (card === null) {
    return (
      <section class="card__section">
        <p class="card__dim">{STRINGS.cardNoCard}</p>
        {view.origin === 'wikipedia' && view.articleStart !== null && (
          <>
            <h3 class="card__heading">{STRINGS.cardArticle}</h3>
            <p class="card__text">{view.articleStart}</p>
          </>
        )}
      </section>
    );
  }
  return (
    <section class="card__section">
      {card.description.split(/\n{2,}/).map((paragraph) => (
        <p key={paragraph} class="card__text">
          {paragraph}
        </p>
      ))}
      <p class="card__mark">{VERIFICATION_MARKS[card.verification]}</p>
    </section>
  );
}

function Shown({ view, fly }: Fly & { readonly view: KnowledgeView }): JSX.Element {
  const area = view.largeAreas[0];
  const hasArticle = view.origin === 'wikipedia' && view.articleStart !== null;
  return (
    <>
      <header class="card__head">
        {area !== undefined && <div class="card__area-name">{LARGE_AREA_NAMES[area]}</div>}
        <h2 id="card-title" class="card__title">
          {view.star.name}
        </h2>
      </header>
      <Text view={view} />
      {!hasArticle && <p class="card__dim">{STRINGS.cardNoArticle}</p>}
      {view.card !== null && view.card.links.length > 0 && <Links links={view.card.links} fly={fly} />}
      {view.areaNodes.length > 0 && <Areas areas={view.areaNodes} fly={fly} />}
    </>
  );
}

function Content({ state, fly }: Fly & { readonly state: CardState }): JSX.Element | null {
  if (state.status === 'shown') return <Shown view={state.view} fly={fly} />;
  const text = state.status === 'failed' ? STRINGS.cardFailed : STRINGS.cardLoading;
  return (
    <p id="card-title" class={state.status === 'failed' ? 'card__problem' : 'card__dim'}>
      {text}
    </p>
  );
}

interface FrameProps {
  readonly close: () => void;
  readonly children: JSX.Element;
}

/** The backdrop (a tap on it closes) and the window with its close button. */
function Frame({ close, children }: FrameProps): JSX.Element {
  const root = useRef<HTMLElement | null>(null);
  useModal(root, close);
  return (
    <div
      class="card-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <section class="card" role="dialog" aria-modal="true" aria-labelledby="card-title" ref={root}>
        <button type="button" class="card__close" aria-label={STRINGS.closeLabel} onClick={close}>
          <span aria-hidden="true">×</span>
        </button>
        <div class="card__scroll">{children}</div>
      </section>
    </div>
  );
}

export function CardWindow({
  state,
  journey,
}: {
  readonly state: CardState;
  readonly journey: SkyJourney;
}): JSX.Element | null {
  const close = useCallback(() => {
    journey.closeCard();
  }, [journey]);
  const fly = useCallback(
    (to: KnowledgeId) => {
      journey.closeCard();
      void journey.flyTo(to);
    },
    [journey],
  );
  if (state.status === 'closed') return null;
  return (
    <Frame close={close}>
      <Content state={state} fly={fly} />
    </Frame>
  );
}
