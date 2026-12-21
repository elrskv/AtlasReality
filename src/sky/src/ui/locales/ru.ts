// The Russian locale: every text the author sees. The content of the atlas is Russian (constitution,
// article 15). Another locale has the same keys (type `Locale`) and its own text; no module outside
// `src/ui/locales` holds a Cyrillic string (lint rule `no-restricted-syntax`).

import type { LargeArea, Verification } from '../../game/core/model';

/** Every text widened to `string`: another locale must have the same keys, but its own text. */
type Widen<T> = T extends string
  ? string
  : T extends (...args: infer A) => string
    ? (...args: A) => string
    : { readonly [K in keyof T]: Widen<T[K]> };

export const ru = {
  /** Windows and lines of the sky. */
  strings: {
    title: 'Атлас',
    starting: 'Небо собирается…',
    offline: 'атлас не отвечает',
    offlineRetry: 'Спрошу ещё раз через несколько секунд',
    broken: 'атлас ответил ошибкой',
    failed: 'небо не смогло запуститься',
    failedHint: 'Обновите страницу; если не поможет — откройте атлас в другом браузере',
    flightNotWritten: 'перелёт не подтверждён, нет связи с атласом',
    flightRefused: 'атлас не записал перелёт',
    flightServiceFailed: 'перелёт не подтверждён, атлас ответил ошибкой',
    backFailed: '«Назад» не подтверждён, нет связи с атласом',
    backRefused: 'атлас не принял «Назад»',
    backServiceFailed: '«Назад» не подтверждён, атлас ответил ошибкой',
    flightUnwritten: 'перелёт не записан',
    backUnwritten: '«Назад» не записан',
    trailElsewhere: 'атлас стоит у другой звезды — небо встало туда',
    /** The service's own text first, then what is not confirmed (clarification 10). */
    flightUnconfirmed: (detail: string): string => `${detail}, перелёт не подтверждён`,
    backUnconfirmed: (detail: string): string => `${detail}, «Назад» не подтверждён`,
    back: 'Назад',
    backLabel: 'Назад, к прошлой звезде',
    resetView: 'Вернуть вид к звезде',
    read: 'Читать',
    readLabel: 'Читать карточку этой звезды',
    /** The buttons of a message (F002 1.2, clarifications 22 and 24). */
    open: 'Открыть',
    openLabel: 'Открыть окно этой звезды',
    show: 'Показать',
    showLabel: 'Показать связи этой звезды',
    nextOnRoute: 'Дальше по маршруту',
    moreWays: 'Другие пути',
    /** The second line under a star's name (F002): its card is being written; it has no way. */
    cardWritingNote: 'пишется…',
    noWaysNote: 'путей нет — «Назад»',
    noWaysMoreNote: 'путей нет — «Назад» или «Ещё» в карточке',
    /** The links of a star the AI proposes (F002 1.2, clarifications 22 and 24). */
    linksButton: 'Связи',
    /** The line of the window while the links are searched, and the second line of the star in the sky. */
    linksSearching: 'ищутся связи…',
    linksSearchingNote: 'ищутся связи…',
    /** The line of the window when the search failed and the service gave no text of its own. */
    linksFailed: 'связи не найдены',
    /** Before the name of a proposed way whose target is in the registry or the author's; not «checked» (article 10). */
    wayConfirmedMark: '✓',
    wayConfirmedLabel: 'из Википедии или ваше',
    wayAiMade: 'создано ИИ',
    waysLeft: 'ещё',
    mode: 'Как показывать пути',
    modeExplorer: 'исследователь',
    modeAtlas: 'атлас',
    waysBar: 'Пути от звезды',
    closeLabel: 'Закрыть карточку',
    cardLoading: 'Открываю карточку…',
    cardFailed: 'карточка не открылась: атлас не ответил',
    cardAreas: 'Области',
    cardLinks: 'Связи',
    cardText: 'Текст карточки',
    cardArticle: 'Начало статьи',
    cardNoCard: 'карточки пока нет',
    cardNoArticle: 'статьи в Википедии нет',
    /** The window's writing controls (F002, items 1, 2, 6, 8). */
    cardWrite: 'Написать карточку',
    cardUnsaved: 'знание из пробного ответа — карточку не написать',
    cardMore: 'Ещё',
    cardRetry: 'Повторить',
    cardWaitingCard: 'ИИ пишет карточку…',
    cardWaitingMore: 'ИИ дописывает карточку…',
    cardWaitTypical: 'обычно около',
    cardWritingFailed: 'карточка не написана',
    cardMoreFailed: 'карточка не дописана',
    /** The line of notices at the end of a writing; `{name}` is the knowledge, `{text}` the reason (F002, item 15). */
    noticeWritten: 'Карточка «{name}» написана',
    noticeExtended: 'Карточка «{name}» дописана',
    noticeFailed: 'Карточка «{name}» не написана: {text}',
    noticeMoreFailed: 'Карточка «{name}» не дописана: {text}',
    noticeLinksFound: 'Связи «{name}» найдены',
    noticeLinksFailed: 'Связи «{name}» не найдены: {text}',
    noticeLinksOnlyNew: 'Пробный прогон: связи только к новым знаниям — в небе их нет',
    cardCorrections: 'Проверка ИИ поправила',
    /** The trial run's lines (F002, item 9, clarification 14). */
    cardTrialCard: 'пробный прогон — карточка не сохранена',
    cardTrialMore: 'пробный прогон — продолжение не сохранено',
    ask: 'Спросить',
    askLabel: 'Ваш вопрос',
    askPlaceholder: 'О чём хочется узнать?',
    askClose: 'Закрыть',
    waiting: 'ИИ отвечает…',
    waitingHint: 'Пока он думает, небо можно осматривать',
    answerRoute: 'Маршрут',
    answerNext: 'Спросить дальше',
    answerClose: 'Закрыть',
    answerDry: 'пробный прогон — ответ не сохранён',
    askLost: 'ответ не найден',
    askRepeat: 'Повторить',
    /** The answer is in, the move to it waits for a flight or the card (F001 1.4, clarification 27). */
    answerReady: 'ответ готов',
    /** The button that opens the last answer. */
    answerOpen: 'Ответ',
    answerOpenLabel: (question: string): string => `Открыть ответ: ${question}`,
    meterFog: 'Туман ответа',
    meterLayer: { back: 'задний слой', front: 'слой звёзд' },
    meterDensity: 'плотность',
    meterFrame: 'кадр',
    meterCost: 'процессор',
    meterMeasure: 'Цена кадра',
    meterSteady: 'Замер 15 с',
    meterSteadyWait: 'не трогайте: ещё',
    meterSteadyHint: 'любое касание, клавиша или колесо начинает отсчёт заново',
    meterSteadyDone: 'замер 15 с:',
    meterMedian: 'медиана',
    meterP90: '90-я доля',
    meterP99: '99-я доля',
    meterFrames: 'кадров',
    meterDrawn: 'нарисовано',
    meterStars: 'звёзд знаний',
    meterSteps: 'шагов луча',
    meterNebula: 'объём туманности',
    meterLightVolume: 'объём света',
    meterFirstFrame: 'первый кадр через',
    meterLight: 'свет звезды',
    seconds: 'с',
    meterMeasuring: 'меряю…',
    meterMeasured: 'кадр с видеокартой, медиана:',
    meterRelit: 'с пересчётом света:',
    meterNoWait: 'цена кадра здесь не меряется',
    /** «Цена кадра» waited for by a fence asked by a timer: a few ms late (T51). */
    meterRough: 'грубо',
    meterTier: { full: 'полный', simple: 'простой' },
    ms: 'мс',
  },
  /** The sky did not start on the video card (spec F001 1.2, clarification 12). */
  noGpu: {
    /** The PC: WebGPU did not start; the link opens the same page in the simple mode. */
    refused: 'Небо не запустилось на видеокарте',
    simpleLink: 'открыть в простом режиме',
    /** The simple mode: the browser gave no WebGL 2; there is no link. */
    no3d: 'Атласу нужна видеокарта, а этот браузер не умеет рисовать трёхмерное небо.',
    no3dHint: 'Откройте атлас в свежем Chrome, Edge или Safari',
    /** The card was taken away while the sky ran. */
    lost: 'Небо потеряло видеокарту',
    reload: 'Перезагрузить',
  },
  /** Page title and the label of the canvas (set when the interface mounts). */
  page: { title: 'Атлас', canvasLabel: 'Трёхмерное небо знаний' },
  /** Names of the large areas as the author sees them (`draft.large_area.name`, probe 020). */
  largeAreas: {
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
  } satisfies Record<LargeArea, string>,
  /**
   * The mark under an answer and a card (constitution, article 10; section 93): while there is no second AI
   * pass the service says `ai_created`, and the mark is «создано ИИ».
   */
  verification: {
    ai_created: 'создано ИИ',
    ai_verified: 'создано ИИ и проверено им же',
    has_source: 'создано ИИ, есть источник',
    human_verified: 'создано ИИ, проверено человеком',
  } satisfies Record<Verification, string>,
  /** The marks of a card while its second pass is not done (F002, item 5); the others are in `verification`. */
  cardMark: {
    checking: 'создано ИИ · ждёт проверки',
    queued: 'создано ИИ · в очереди на проверку',
  },
  /** The status words of a link that is not an established fact (F002, clarification 9). */
  linkWord: {
    theory: 'теория',
    hypothesis: 'гипотеза',
    interpretation: 'толкование',
  } satisfies Record<'theory' | 'hypothesis' | 'interpretation', string>,
  /** Texts of the service's error codes (ProblemDetails `type`, ADR 0008); a code not listed here has none. */
  errors: {
    'invalid-input': 'атлас не понял запрос',
    'not-found': 'такого знания в атласе нет',
    'ai-timeout': 'ИИ не ответил вовремя',
    'ai-bad-answer': 'ИИ ответил в непонятной форме',
    'ai-unavailable': 'ИИ сейчас недоступен',
    'nothing-behind': 'позади ничего нет',
    'forbidden-origin': 'атлас не принимает запросы с чужого сайта',
    'links-in-progress': 'связи этого знания уже ищутся',
  },
  /** Texts the api layer gives when the service gave none. */
  api: {
    offline: 'нет связи с атласом',
    serviceError: 'атлас ответил ошибкой',
    malformed: 'атлас ответил непонятно',
  },
} as const;

/** The shape of a locale, derived from `ru`: a locale missing a key does not compile. */
export type Locale = Widen<typeof ru>;
