// Every text the sky shows, in one place. The content of the atlas is Russian (constitution, article 15).

import type { LargeArea, Verification } from '../game/model';

export const STRINGS = {
  title: 'Атлас',
  starting: 'Небо собирается…',
  offline: 'атлас не отвечает',
  offlineRetry: 'Спрошу ещё раз через несколько секунд',
  broken: 'атлас ответил ошибкой',
  failed: 'небо не смогло запуститься',
  failedHint: 'Обновите страницу; если не поможет — откройте атлас в другом браузере',
  unsupported: 'этот браузер не умеет трёхмерную графику',
  unsupportedHint: 'Откройте атлас в свежем Chrome, Edge или Safari',
  flightNotWritten: 'перелёт не записан, нет связи с атласом',
  flightRefused: 'атлас не записал перелёт',
  backFailed: 'вернуться не вышло: атлас не ответил',
  meterFrame: 'кадр',
  meterCost: 'процессор',
  meterMeasure: 'замерить',
  meterMeasuring: 'меряю…',
  meterMeasured: 'кадр с видеокартой, медиана:',
  meterNoWait: 'браузер не даёт дождаться видеокарты',
  meterTier: { full: 'полный', simple: 'простой' },
  ms: 'мс',
} as const;

/** Names of the large areas as the author sees them (`draft.large_area.name`, probe 020). */
export const LARGE_AREA_NAMES: Readonly<Record<LargeArea, string>> = {
  math: 'Математика и логика',
  physics: 'Физика',
  chemistry: 'Химия и вещества',
  space: 'Космос',
  earth: 'Земля',
  life: 'Живая природа',
  medicine: 'Медицина и здоровье',
  mind: 'Психика и поведение',
  language: 'Язык и письменность',
  tech: 'Техника',
  society: 'Общество',
  history: 'История',
  military: 'Военное дело',
  religion: 'Религия и мифология',
  philosophy: 'Философия',
  art: 'Искусство и развлечения',
  sport: 'Спорт',
  everyday: 'Культура и быт',
};

/**
 * The mark under an answer and a card (constitution, article 10; section 93): while there is no second AI
 * pass the service says `ai_created`, and the mark is «создано ИИ».
 */
export const VERIFICATION_MARKS: Readonly<Record<Verification, string>> = {
  ai_created: 'создано ИИ',
  ai_verified: 'создано ИИ и проверено им же',
  has_source: 'создано ИИ, есть источник',
  human_verified: 'проверено человеком',
};
