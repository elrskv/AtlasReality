// The text of a card: paragraphs with star words, the mark of the check, the corrections, the trial lines
// (spec F002, items 4, 5, 9; clarifications 8, 10, 14, 21). Layout comes from `textLayout`.

import type { JSX } from 'preact';
import { mentionStar, type Paragraph } from '../../game/card/cardText';
import type { Card, KnownStar } from '../../game/core/model';
import { locale } from '../locales/locale';
import type { TextLayout } from './cardView';

interface Fly {
  readonly fly: (to: KnownStar) => void;
}

function Paragraphs({
  paragraphs,
  card,
  fly,
}: Fly & { readonly paragraphs: readonly Paragraph[]; readonly card: Card }): JSX.Element {
  return (
    <>
      {paragraphs.map((paragraph, index) => (
        <p key={index} class="card__text">
          {paragraph.map((segment, at) => {
            if (segment.kind === 'text') return segment.text;
            if (segment.kind === 'dim') {
              // A word of a star a trial invented: visible, not pressable, no underline.
              return (
                <span key={at} class="card__word card__word--dim">
                  {segment.text}
                </span>
              );
            }
            const star = mentionStar(card, segment.mention);
            return (
              <button
                // Keyed by what it leads to: a new word at the same place is a new button, so the focus on
                // the old one is not handed to it (the window's focus keeper then takes it to the title).
                key={`${String(star?.id ?? '-')}:${segment.text}:${String(at)}`}
                type="button"
                class="card__word"
                onClick={() => {
                  if (star !== null) fly(star);
                }}
              >
                {segment.text}
              </button>
            );
          })}
        </p>
      ))}
    </>
  );
}

function Mark({ layout }: { readonly layout: TextLayout }): JSX.Element {
  const { marks } = layout;
  const mark = marks.first;
  const text = mark === 'checking' || mark === 'queued' ? locale.cardMark[mark] : locale.verification[mark];
  return (
    <>
      {marks.trial === 'card' && <p class="card__trial">{locale.strings.cardTrialCard}</p>}
      <p class="card__mark">{text}</p>
      {marks.corrections.length > 0 && (
        <div class="card__corrections">
          <h3 class="card__heading">{locale.strings.cardCorrections}</h3>
          <ul class="card__correction-list">
            {marks.corrections.map((line, index) => (
              <li key={index}>{line}</li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

/** The description with its marks; a trial «more» has its own mark under the second paragraph. */
export function CardText({
  card,
  layout,
  fly,
}: Fly & { readonly card: Card; readonly layout: TextLayout }): JSX.Element {
  return (
    <section class="card__section">
      <Paragraphs paragraphs={layout.head} card={card} fly={fly} />
      <Mark layout={layout} />
      {layout.tail.length > 0 && <Paragraphs paragraphs={layout.tail} card={card} fly={fly} />}
      {layout.marks.trial === 'more' && <p class="card__trial">{locale.strings.cardTrialMore}</p>}
    </section>
  );
}

/** A knowledge with no card: the start of the article, if there is one. */
export function ArticleStart({ articleStart }: { readonly articleStart: string | null }): JSX.Element {
  return (
    <section class="card__section">
      <p class="card__dim">{locale.strings.cardNoCard}</p>
      {articleStart !== null && (
        <>
          <h3 class="card__heading">{locale.strings.cardArticle}</h3>
          <p class="card__text">{articleStart}</p>
        </>
      )}
    </section>
  );
}
