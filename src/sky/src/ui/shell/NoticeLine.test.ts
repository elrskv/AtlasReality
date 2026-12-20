import { signal } from '@preact/signals';
import { describe, expect, it } from 'vitest';
import type { CardNotice } from '../../game/card/notices';
import type { Notice } from '../../game/journey/flightNotice';
import { NoticeLine, type NoticeModel } from './NoticeLine';
import { draw } from '../core/uiTesting';

function modelOf(notice: Notice | null, card: CardNotice | null = null, blocked = false): NoticeModel {
  return {
    notice: signal(notice),
    dismiss: () => undefined,
    card: signal(card),
    act: () => undefined,
    blocked: signal(blocked),
    dismissCard: () => undefined,
  };
}

function lineOf(notice: Notice | null): string {
  return draw(NoticeLine({ model: modelOf(notice) })).text;
}

describe('the notice line of a card (F002 1.2)', () => {
  it.each([
    ['read', 'Читать'],
    ['open', 'Открыть'],
    ['show', 'Показать'],
  ] as const)('gives «%s» its button', (action, word) => {
    const drawn = draw(NoticeLine({ model: modelOf(null, { id: 7, text: 'x', action }) }));
    expect(drawn.text).toBe(`x${word}`);
  });

  it('keeps the button during a flight or a reveal, marked as not acting', () => {
    const card: CardNotice = { id: 7, text: 'x', action: 'read' };
    const drawn = draw(NoticeLine({ model: modelOf(null, card, true) }));
    const button = drawn.hosts.find((host) => host.props['class'] === 'notice__read');
    expect(button?.props['aria-disabled']).toBe(true);
  });
});

describe('the notice line of a flight or «Назад»', () => {
  it('reads the fixed texts of the plain notices', () => {
    expect(lineOf('flight-not-written')).toBe('перелёт не подтверждён, нет связи с атласом');
    expect(lineOf('flight-refused')).toBe('атлас не записал перелёт');
    expect(lineOf('back-failed')).toBe('«Назад» не подтверждён, нет связи с атласом');
  });

  it('reads the notices of a trail that was read: no word of a lost connection', () => {
    expect(lineOf('flight-unwritten')).toBe('перелёт не записан');
    expect(lineOf('back-unwritten')).toBe('«Назад» не записан');
    expect(lineOf('trail-elsewhere')).toBe('атлас стоит у другой звезды — небо встало туда');
  });

  it('reads the notices of a service failure with no text and of a refused «Назад»', () => {
    expect(lineOf('flight-service-failed')).toBe('перелёт не подтверждён, атлас ответил ошибкой');
    expect(lineOf('back-service-failed')).toBe('«Назад» не подтверждён, атлас ответил ошибкой');
    expect(lineOf('back-refused')).toBe('атлас не принял «Назад»');
  });

  it("reads the service's text with the flight not confirmed", () => {
    expect(lineOf({ kind: 'flight-unconfirmed', detail: 'Сервис упал при записи' })).toBe(
      'Сервис упал при записи, перелёт не подтверждён',
    );
  });

  it("reads the service's text with «Назад» not confirmed", () => {
    expect(lineOf({ kind: 'back-unconfirmed', detail: 'Сервис упал при записи' })).toBe(
      'Сервис упал при записи, «Назад» не подтверждён',
    );
  });

  it('reads nothing when there is no notice', () => {
    expect(lineOf(null)).toBe('');
  });
});
