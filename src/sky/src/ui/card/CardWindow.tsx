// The card window (task T24, split in F002 T10): a modal over the sky for the star whose card the author asked
// for. It shows the description or, where there is no card, the start of the article; the button, the wait
// or the error of a writing; the links; the areas that are knowledge as buttons. Opening it never flies
// anywhere (spec F001, «Поведение»). The content changes in place: the window and its scroll are never rebuilt.

import type { ReadonlySignal } from '@preact/signals';
import type { JSX } from 'preact';
import { useCallback, useEffect, useRef } from 'preact/hooks';
import type { CardActions } from '../../game/card/cardActions';
import type { CardState } from '../../game/card/cardViews';
import { cardOffer, linksOffer, listedLinks, type SavedBase } from '../../game/card/cardText';
import type { CardWriting as WritingMachine } from '../../game/card/cardWriting';
import type { KnowledgeId, KnowledgeView, KnownStar } from '../../game/core/model';
import { Areas, Links } from './CardLinks';
import { ArticleStart, CardText } from './CardText';
import { CardWriting } from './CardWriting';
import { textLayout, waitOf } from './cardView';
import type { SkyJourney } from '../core/skyJourney';
import { locale } from '../locales/locale';
import { ALONGSIDE, useModal } from '../core/useModal';
import './card.css';

/** What the window needs of the writing of cards, and of the clock for its counter. */
export interface CardDeps {
  readonly writing: Pick<WritingMachine, 'entries' | 'keyOf' | 'writingInput'>;
  /** The presses of the window; each shuts the window first (clarification 22). */
  readonly actions: Pick<CardActions, 'write' | 'more' | 'retry' | 'links'>;
  /** What a trial «more» keeps of the saved card under it (`KnowledgeBook.savedBaseOf`). */
  readonly savedBaseOf: (id: KnowledgeId) => SavedBase | null;
  /** The game's clock, ms since the epoch (the press is stamped by it). */
  readonly now: () => number;
  /** Whether a flight is on: the button of the links waits for the arrival (clarification 23). */
  readonly flying: ReadonlySignal<boolean>;
  /** The sky shows the star of `id` now: only such a star can show its ways («Связи», clarification 24). */
  readonly onSky: (id: KnowledgeId) => boolean;
}

interface Fly {
  /** Fly to a star; what is known of it places it if the sky does not show it. */
  readonly fly: (to: KnownStar) => void;
}

interface Dealing {
  readonly deps: CardDeps | undefined;
}

function Writing({ view, deps }: Dealing & { readonly view: KnowledgeView }): JSX.Element | null {
  if (deps === undefined) return null;
  const id = view.star.id;
  const { writing, actions } = deps;
  const input = writing.writingInput(id);
  return (
    <CardWriting
      offer={cardOffer(view, input)}
      links={linksOffer(view, input, deps.flying.value, deps.onSky(id))}
      now={deps.now}
      waitFor={(now, kind) =>
        waitOf(kind, writing.entries.value.get(writing.keyOf(id)), now, view.cardWritingP50Seconds)
      }
      actions={{
        write: () => void actions.write(id),
        more: () => void actions.more(id),
        retry: () => void actions.retry(id),
        links: () => void actions.links(id),
      }}
    />
  );
}

function Shown({ view, fly, deps }: Fly & Dealing & { readonly view: KnowledgeView }): JSX.Element {
  const area = view.largeAreas[0];
  // Only a knowledge the AI or the author made has no article; a Wikipedia one the service cannot read says nothing.
  const noArticle = view.origin !== 'wikipedia';
  const { card } = view;
  const layout = textLayout(view, view.trial === 'more' ? (deps?.savedBaseOf(view.star.id) ?? null) : null);
  const listed = listedLinks(view, deps?.onSky(view.star.id) ?? true);
  return (
    <>
      <header class="card__head">
        {area !== undefined && <div class="card__area-name">{locale.largeAreas[area]}</div>}
        <h2 id="card-title" class="card__title" tabIndex={-1}>
          {view.star.name}
        </h2>
      </header>
      {card === null || layout === null ? (
        <ArticleStart articleStart={view.origin === 'wikipedia' ? view.articleStart : null} />
      ) : (
        <CardText card={card} layout={layout} fly={fly} />
      )}
      {card === null && noArticle && <p class="card__dim">{locale.strings.cardNoArticle}</p>}
      <Writing view={view} deps={deps} />
      {listed.length > 0 && <Links links={listed} fly={fly} />}
      {view.areaNodes.length > 0 && <Areas areas={view.areaNodes} fly={fly} />}
    </>
  );
}

function Content({ state, fly, deps }: Fly & Dealing & { readonly state: CardState }): JSX.Element | null {
  if (state.status === 'shown') return <Shown view={state.view} fly={fly} deps={deps} />;
  const text = state.status === 'failed' ? locale.strings.cardFailed : locale.strings.cardLoading;
  return (
    <p id="card-title" tabIndex={-1} class={state.status === 'failed' ? 'card__problem' : 'card__dim'}>
      {text}
    </p>
  );
}

/**
 * The focus of the keyboard stays on the title when what held it leaves the window (a button that became a
 * wait, a text that replaced it): otherwise it would fall to the page behind (spec F002, clarification 13).
 */
function useFocusKeeper(root: { current: HTMLElement | null }): void {
  const held = useRef<Element | null>(null);
  useEffect(() => {
    const element = root.current;
    if (element === null) return undefined;
    // The window's own buttons, and those of the line of messages over it, which Tab reaches (BUG-025).
    const ours = (target: EventTarget | null): target is Element =>
      target instanceof Element && (element.contains(target) || target.closest(ALONGSIDE) !== null);
    const onIn = (event: FocusEvent): void => {
      held.current = ours(event.target) ? event.target : null;
    };
    document.addEventListener('focusin', onIn);
    // A part of the window redraws by itself (a signal), not through this component, and a message goes when it
    // is dismissed: watch the DOM of both.
    const watch = new MutationObserver(() => {
      const gone = held.current;
      if (gone === null || gone.isConnected) return;
      held.current = null;
      // Another control took the focus already: leave it there.
      if (ours(document.activeElement)) return;
      // The reader keeps their place in the text: the content changes in place (clarification 13).
      element.querySelector<HTMLElement>('#card-title')?.focus({ preventScroll: true });
    });
    watch.observe(element, { childList: true, subtree: true });
    watch.observe(document.body, { childList: true, subtree: true });
    return () => {
      document.removeEventListener('focusin', onIn);
      watch.disconnect();
    };
  }, [root]);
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
  useFocusKeeper(root);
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
      {/* No aria-modal: the layers behind (the sky's, the boot screen's) are `inert`, which shuts them for the
          reader too, and the line of messages
          over the card (outside this subtree) belongs to the window while it is open (BUG-025). */}
      <section class="card" role="dialog" aria-labelledby="card-title" ref={root}>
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
  cardDeps,
}: {
  readonly state: CardState;
  readonly journey: SkyJourney;
  /** The writing of cards; without it the window only reads. */
  readonly cardDeps?: CardDeps;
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
      <Content state={state} fly={fly} deps={cardDeps} />
    </Frame>
  );
}
