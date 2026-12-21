// The links and the areas of a card window (spec F002, item 4, clarification 9): a link is a button in the
// colour of its family with a line «how they are bound» and a status word; a link with no target is dim text.

import type { JSX } from 'preact';
import type { ListedLink } from '../../game/card/cardText';
import type { WayMark } from '../../game/card/proposed';
import type { CardLink, KnowledgeView, KnownStar } from '../../game/core/model';
import { cssColour, FAMILY_COLOURS } from '../../game/core/palette';
import { locale } from '../locales/locale';
import { linkParts } from './cardView';

interface Fly {
  /** Fly to a star; what is known of it places it if the sky does not show it. */
  readonly fly: (to: KnownStar) => void;
}

/** The marks of a way the AI proposed, as on its plate in the sky (spec F002 1.2, clarification 24; article 10). */
function WayMarks({ mark }: { readonly mark: WayMark | null }): JSX.Element | null {
  if (mark === null || !mark.aiMade) return null;
  const s = locale.strings;
  return (
    <>
      {mark.confirmed && (
        <span class="card__link-word" title={s.wayConfirmedLabel} aria-label={s.wayConfirmedLabel}>
          {s.wayConfirmedMark}
        </span>
      )}
      <span class="card__link-word">{s.wayAiMade}</span>
    </>
  );
}

function LinkBody({ link, mark }: { readonly link: CardLink; readonly mark: WayMark | null }): JSX.Element {
  const parts = linkParts(link);
  return (
    <>
      <span class="card__link-head">
        <span class="card__link-name">{link.name}</span>
        {link.label !== null && <span class="card__link-label">{link.label}</span>}
        {parts.word !== null && <span class="card__link-word">{locale.linkWord[parts.word]}</span>}
        <WayMarks mark={mark} />
      </span>
      {parts.claim !== null && <span class="card__link-claim">{parts.claim}</span>}
    </>
  );
}

function LinkRow({ link, mark, fly }: Fly & ListedLink): JSX.Element {
  const family = link.family === null ? 'var(--ink-dim)' : cssColour(FAMILY_COLOURS[link.family]);
  const to = link.to;
  if (to === null) {
    // A trial card's invented knowledge has no star yet: dim, no button, no underline.
    return (
      <div class="card__link card__link--dim" style={`--family: ${family}`}>
        <LinkBody link={link} mark={mark} />
      </div>
    );
  }
  return (
    <button
      type="button"
      class="card__link"
      style={`--family: ${family}`}
      onClick={() => {
        fly({ id: to, name: link.name, kind: link.kind });
      }}
    >
      <LinkBody link={link} mark={mark} />
    </button>
  );
}

export function Links({ links, fly }: Fly & { readonly links: readonly ListedLink[] }): JSX.Element {
  return (
    <section class="card__section">
      <h3 class="card__heading">{locale.strings.cardLinks}</h3>
      <ul class="card__list">
        {links.map(({ link, mark }, i) => (
          // Two links may lead to the same knowledge under different captions.
          <li key={`${String(link.to)}:${String(i)}`}>
            <LinkRow link={link} mark={mark} fly={fly} />
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Areas({ areas, fly }: Fly & { readonly areas: KnowledgeView['areaNodes'] }): JSX.Element {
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
