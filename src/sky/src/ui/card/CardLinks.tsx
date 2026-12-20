// The links and the areas of a card window (spec F002, item 4, clarification 9): a link is a button in the
// colour of its family with a line «how they are bound» and a status word; a link with no target is dim text.

import type { JSX } from 'preact';
import type { CardLink, KnowledgeView, KnownStar } from '../../game/core/model';
import { cssColour, FAMILY_COLOURS } from '../../game/core/palette';
import { locale } from '../locales/locale';
import { linkParts } from './cardView';

interface Fly {
  /** Fly to a star; what is known of it places it if the sky does not show it. */
  readonly fly: (to: KnownStar) => void;
}

function LinkBody({ link }: { readonly link: CardLink }): JSX.Element {
  const parts = linkParts(link);
  return (
    <>
      <span class="card__link-head">
        <span class="card__link-name">{link.name}</span>
        {link.label !== null && <span class="card__link-label">{link.label}</span>}
        {parts.word !== null && <span class="card__link-word">{locale.linkWord[parts.word]}</span>}
      </span>
      {parts.claim !== null && <span class="card__link-claim">{parts.claim}</span>}
    </>
  );
}

function LinkRow({ link, fly }: Fly & { readonly link: CardLink }): JSX.Element {
  const family = link.family === null ? 'var(--ink-dim)' : cssColour(FAMILY_COLOURS[link.family]);
  const to = link.to;
  if (to === null) {
    // A trial card's invented knowledge has no star yet: dim, no button, no underline.
    return (
      <div class="card__link card__link--dim" style={`--family: ${family}`}>
        <LinkBody link={link} />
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
      <LinkBody link={link} />
    </button>
  );
}

export function Links({ links, fly }: Fly & { readonly links: readonly CardLink[] }): JSX.Element {
  return (
    <section class="card__section">
      <h3 class="card__heading">{locale.strings.cardLinks}</h3>
      <ul class="card__list">
        {links.map((link, i) => (
          // Two links may lead to the same knowledge under different captions.
          <li key={`${String(link.to)}:${String(i)}`}>
            <LinkRow link={link} fly={fly} />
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
