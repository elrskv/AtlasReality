import { signal } from '@preact/signals';
import { describe, expect, it } from 'vitest';
import type { Notice } from '../../game/journey/flightNotice';
import { NoticeLine, type NoticeModel } from './NoticeLine';
import { draw } from '../core/uiTesting';

function lineOf(notice: Notice | null): string {
  const model: NoticeModel = {
    notice: signal(notice),
    dismiss: () => undefined,
    card: signal(null),
    read: () => undefined,
    dismissCard: () => undefined,
  };
  return draw(NoticeLine({ model })).text;
}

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
