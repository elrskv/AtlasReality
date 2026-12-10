// The card window (task T24): a modal over the sky for the star whose card the author asked for. It shows
// the description or, where there is no card, the start of the article; the links in the colour of their
// family; the areas that are knowledge as buttons. Opening it never flies anywhere (spec F001, «Поведение»).

import type { JSX } from 'preact';
import { useCallback, useRef } from 'preact/hooks';
import type { CardState } from '../game/cardViews';
import type { CardLink, KnowledgeId, KnowledgeView, KnownStar } from '../game/model';
import { cssColour, FAMILY_COLOURS } from '../game/palette';
import type { SkyJourney } from './SkyWindows';
import { locale } from './locale';
import { useModal } from './useModal';
import './card.css';

interface Fly {
  /** Fly to a star; what is known of it places it if the sky does not show it. */
  readonly fly: (to: KnownStar) => void;
}

function LinkButton({
  link,
  to,
  fly,
}: Fly & { readonly link: CardLink; readonly to: KnowledgeId }): JSX.Element {
  return (
    <button
      type="button"
      class="card__link"
      style={`--family: ${link.family === null ? 'var(--ink-dim)' : cssColour(FAMILY_COLOURS[link.family])}`}
      onClick={() => {
        fly({ id: to, name: link.name, kind: link.kind });
      }}
    >
      <span class="card__link-name">{link.name}</span>
      {link.label !== null && <span class="card__link-label">{link.label}</span>}
    </button>
  );
}

function Links({ links, fly }: Fly & { readonly links: readonly CardLink[] }): JSX.Element {
  return (
    <section class="card__section">
      <h3 class="card__heading">{locale.strings.cardLinks}</h3>
      <ul class="card__list">
        {links.map((link, i) => (
          // Two links may lead to the same knowledge under different captions.
          <li key={`${String(link.to)}:${String(i)}`}>
            {link.to === null ? (
              // A trial card's invented knowledge has no star yet: plain dim text, not a button.
              <span class="card__link-name" style="color: var(--ink-dim)">
                {link.name}
              </span>
            ) : (
              <LinkButton link={link} to={link.to} fly={fly} />
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Areas({ areas, fly }: Fly & { readonly areas: KnowledgeView['areaNodes'] }): JSX.Element {
  return (
    <section class="card__section">
      <h3 class="card__heading">{locale.strings.cardAreas}</h3>
      <ul class="card__list card__list--areas">
        {areas.map((area) => (
          <li key={area.id}>
            <button
              type="button"
              class="card__area"
              onClick={() => {
                fly({ id: area.id, name: area.name, kind: null });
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
        <p class="card__dim">{locale.strings.cardNoCard}</p>
        {view.origin === 'wikipedia' && view.articleStart !== null && (
          <>
            <h3 class="card__heading">{locale.strings.cardArticle}</h3>
            <p class="card__text">{view.articleStart}</p>
          </>
        )}
      </section>
    );
  }
  return (
    <section class="card__section">
      {card.description.split(/\n{2,}/).map((paragraph, index) => (
        <p key={index} class="card__text">
          {paragraph}
        </p>
      ))}
      <p class="card__mark">{locale.verification[card.verification]}</p>
    </section>
  );
}

function Shown({ view, fly }: Fly & { readonly view: KnowledgeView }): JSX.Element {
  const area = view.largeAreas[0];
  // Only a knowledge the AI or the author made has no article; a Wikipedia one the service cannot read says nothing.
  const noArticle = view.origin !== 'wikipedia';
  return (
    <>
      <header class="card__head">
        {area !== undefined && <div class="card__area-name">{locale.largeAreas[area]}</div>}
        <h2 id="card-title" class="card__title">
          {view.star.name}
        </h2>
      </header>
      <Text view={view} />
      {noArticle && <p class="card__dim">{locale.strings.cardNoArticle}</p>}
      {view.card !== null && view.card.links.length > 0 && <Links links={view.card.links} fly={fly} />}
      {view.areaNodes.length > 0 && <Areas areas={view.areaNodes} fly={fly} />}
    </>
  );
}

function Content({ state, fly }: Fly & { readonly state: CardState }): JSX.Element | null {
  if (state.status === 'shown') return <Shown view={state.view} fly={fly} />;
  const text = state.status === 'failed' ? locale.strings.cardFailed : locale.strings.cardLoading;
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

/** The backdrop (a press that began and ended on it closes) and the window with its close button. */
function Frame({ close, children }: FrameProps): JSX.Element {
  const root = useRef<HTMLElement | null>(null);
  // Whether the press now under way began on the backdrop: dragging a selection out of the card does not close it.
  const pressedOnBackdrop = useRef(false);
  useModal(root, close, { blocking: true, focus: 'first' });
  return (
    <div
      class="card-backdrop"
      onPointerDown={(event) => {
        pressedOnBackdrop.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        if (pressedOnBackdrop.current && event.target === event.currentTarget) close();
        pressedOnBackdrop.current = false;
      }}
      onContextMenu={(event) => {
        // The menu of the page has nothing for the sky behind; over the card's text it stays (copy).
        if (event.target === event.currentTarget) event.preventDefault();
      }}
    >
      <section class="card" role="dialog" aria-modal="true" aria-labelledby="card-title" ref={root}>
        <button type="button" class="card__close" aria-label={locale.strings.closeLabel} onClick={close}>
          <span aria-hidden="true">×</span>
        </button>
        {/* Focusable, so a long card with no buttons in it scrolls from the keyboard. */}
        <div class="card__scroll" tabIndex={0} aria-label={locale.strings.cardText}>
          {children}
        </div>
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
    (to: KnownStar) => {
      journey.flyFromCard(to);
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
