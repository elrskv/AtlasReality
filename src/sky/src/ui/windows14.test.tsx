// The windows of version 1.4 (task T76): «Ответ», «Лететь», «ответ готов», the failure line and the meter's new
// lines. They are called as functions (no DOM here), each with a model made of signals.

import { signal } from '@preact/signals-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AskFailure } from '../game/asking';
import type { Drawn as DrawnFrame } from '../game/frameStats';
import type { AnsweredQuestion } from '../game/model';
import { AnswerButton } from './AnswerButton';
import { FlyButton, type ChosenWay } from './FlyButton';
import type { Notice } from '../game/journey';
import { Meter, type MeterModel } from './Meter';
import { FloatingLine } from './mount';
import type { NoticeModel } from './NoticeLine';
import { QuestionFailure } from './QuestionFailure';
import { AskCorner, type QuestionModel } from './QuestionWindow';
import { click, draw, withClass } from './uiTesting';

const answered: AnsweredQuestion = {
  id: 7,
  question: 'Почему небо синее?',
  answer: 'Из-за рассеяния света.',
  verification: 'ai_created',
  route: [],
  next: [],
  askedAt: 0,
};

describe('AnswerButton', () => {
  const make = (last: AnsweredQuestion | null, open: boolean, available = true) => {
    const openAnswer = vi.fn();
    const model = {
      lastAnswer: signal(last),
      windowOpen: signal(open),
      available: signal(available),
      openAnswer,
    };
    return { model, openAnswer };
  };

  it('stands while there is a last answer and its window is shut; a click opens the answer', () => {
    const { model, openAnswer } = make(answered, false);
    const drawn = draw(AnswerButton({ model }));
    expect(drawn.text).toBe('Ответ');
    click(drawn.hosts[0]);
    expect(openAnswer).toHaveBeenCalledOnce();
  });

  it('says which question it opens, for a screen reader', () => {
    const drawn = draw(AnswerButton({ model: make(answered, false).model }));
    expect(drawn.hosts[0]?.props['aria-label']).toBe(`Открыть ответ: ${answered.question}`);
  });

  it('is not drawn without an answer or with the window open', () => {
    expect(draw(AnswerButton({ model: make(null, false).model })).hosts).toHaveLength(0);
    expect(draw(AnswerButton({ model: make(answered, true).model })).hosts).toHaveLength(0);
  });

  it('is not drawn while the game does not offer the answer (a reveal is running)', () => {
    const { model } = make(answered, false, false);
    expect(draw(AnswerButton({ model })).hosts).toHaveLength(0);
    model.available.value = true;
    expect(draw(AnswerButton({ model })).hosts).toHaveLength(1);
  });
});

describe('FlyButton', () => {
  const way: ChosenWay = { name: 'Рассеяние Рэлея', caption: 'теория' };

  it('names the chosen way and its link; «Лететь» flies', () => {
    const fly = vi.fn();
    const drawn = draw(FlyButton({ model: { way: signal<ChosenWay | null>(way), fly } }));
    expect(withClass(drawn, 'fly__name')[0]?.text).toBe(way.name);
    expect(withClass(drawn, 'fly__kind')[0]?.text).toBe('теория');
    const button = withClass(drawn, 'fly__button')[0];
    expect(button?.text).toBe('Лететь');
    expect(button?.props['aria-label']).toBe('Лететь: Рассеяние Рэлея');
    click(button);
    expect(fly).toHaveBeenCalledOnce();
  });

  it('leaves out the kind of a link that has no caption', () => {
    const drawn = draw(
      FlyButton({ model: { way: signal<ChosenWay | null>({ name: 'Свет', caption: null }), fly: vi.fn() } }),
    );
    expect(withClass(drawn, 'fly__kind')).toHaveLength(0);
  });

  it('is not drawn while no way is chosen', () => {
    const drawn = draw(FlyButton({ model: { way: signal<ChosenWay | null>(null), fly: vi.fn() } }));
    expect(drawn.hosts).toHaveLength(0);
  });
});

function questionModel(
  over: Partial<{
    busy: boolean;
    failure: AskFailure | null;
    repeat: boolean;
    answer: AnsweredQuestion;
    ofAnswer: boolean;
  }>,
) {
  const repeat = vi.fn(() => Promise.resolve());
  const dismissFailure = vi.fn();
  const model: QuestionModel = {
    fieldOpen: signal(false),
    busy: signal(over.busy ?? false),
    answer: signal(over.answer ?? null),
    failure: signal(over.failure ?? null),
    failureOfAnswer: signal(over.ofAnswer ?? false),
    draft: signal(''),
    canRepeat: signal(over.repeat ?? false),
    openField: vi.fn(),
    closeField: vi.fn(),
    setDraft: vi.fn(),
    closeAnswer: vi.fn(),
    dismissFailure,
    ask: vi.fn(() => Promise.resolve()),
    askNext: vi.fn(() => Promise.resolve()),
    repeat,
  };
  return { model, repeat, dismissFailure };
}

describe('AskCorner', () => {
  it('shows the waiting while the AI answers', () => {
    const { model } = questionModel({ busy: true });
    const drawn = draw(AskCorner({ model }));
    expect(withClass(drawn, 'question__pulse')[0]?.text).toBe('ИИ отвечает…');
    expect(withClass(drawn, 'question__status')[0]?.text).toContain('ИИ отвечает');
  });

  it('says «ответ готов» in place of the waiting while the move to the answer waits', () => {
    const { model } = questionModel({ busy: true });
    const ready = signal(true);
    const drawn = draw(AskCorner({ model, ready }));
    expect(drawn.text).toContain('ответ готов');
    expect(drawn.text).not.toContain('ИИ отвечает');
    expect(withClass(drawn, 'question__status')[0]?.text).toBe('ответ готов');
  });

  it('shows «Спросить» when nothing is asked, whatever `ready` says', () => {
    const { model } = questionModel({});
    const drawn = draw(AskCorner({ model, ready: signal(true) }));
    expect(withClass(drawn, 'question__open')[0]?.text).toBe('Спросить');
    expect(drawn.text).not.toContain('ответ готов');
  });
});

describe('QuestionFailure', () => {
  // The sky's tests have no DOM: the focus goes through a stand-in `document`, a moment later.
  const focused = vi.fn<(selector: string) => void>();
  beforeEach(() => {
    vi.useFakeTimers();
    focused.mockClear();
    vi.stubGlobal('document', {
      querySelector: (selector: string) => ({
        focus: () => {
          focused(selector);
        },
      }),
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('gives the focus back to «Спросить» after «Повторить» and after the close', () => {
    const { model } = questionModel({ failure: { reason: 'lost' }, repeat: true });
    const buttons = draw(QuestionFailure({ model })).hosts.filter((host) => host.tag === 'button');
    click(buttons[0]);
    click(buttons[1]);
    vi.runAllTimers();
    expect(focused.mock.calls).toEqual([['.question__open'], ['.question__open']]);
  });

  it('is its own line with «Повторить» and a close button; both act', () => {
    const { model, repeat, dismissFailure } = questionModel({
      failure: { reason: 'lost' },
      repeat: true,
    });
    const drawn = draw(QuestionFailure({ model }));
    expect(withClass(drawn, 'question__failure')[0]?.text).toBe('ответ не найден');
    const buttons = drawn.hosts.filter((host) => host.tag === 'button');
    expect(buttons.map((button) => button.text)).toEqual(['Повторить', 'Закрыть']);
    click(buttons[0]);
    click(buttons[1]);
    expect(repeat).toHaveBeenCalledOnce();
    expect(dismissFailure).toHaveBeenCalledOnce();
  });

  it('gives the service its own text and no «Повторить» where it cannot repeat', () => {
    const { model } = questionModel({ failure: { reason: 'service', message: 'ИИ недоступен' } });
    const drawn = draw(QuestionFailure({ model }));
    expect(withClass(drawn, 'question__failure')[0]?.text).toBe('ИИ недоступен');
    expect(drawn.hosts.filter((host) => host.tag === 'button')).toHaveLength(1);
  });

  it('is not drawn without a failure, while the AI answers, or with the field open', () => {
    expect(draw(QuestionFailure({ model: questionModel({}).model })).hosts).toHaveLength(0);
    const waiting = questionModel({ busy: true, failure: { reason: 'lost' } });
    expect(draw(QuestionFailure({ model: waiting.model })).hosts).toHaveLength(0);
    const open = questionModel({ failure: { reason: 'lost' } });
    const withField: QuestionModel = { ...open.model, fieldOpen: signal(true) };
    expect(draw(QuestionFailure({ model: withField })).hosts).toHaveLength(0);
  });

  it('stays in its own line while an old answer is open, when the failed question was a new one', () => {
    const { model } = questionModel({ failure: { reason: 'lost' }, answer: answered, ofAnswer: false });
    const drawn = draw(QuestionFailure({ model }));
    expect(withClass(drawn, 'question__failure')).toHaveLength(1);
    expect(withClass(drawn, 'question__notice')).toHaveLength(1);
  });

  it('leaves the failure to the open answer when its own suggested question failed', () => {
    const { model } = questionModel({ failure: { reason: 'lost' }, answer: answered, ofAnswer: true });
    expect(draw(QuestionFailure({ model })).hosts).toHaveLength(0);
  });
});

describe('the floating line over an open card', () => {
  const notices: NoticeModel = {
    notice: signal<Notice | null>('flight-refused'),
    dismiss: vi.fn(),
    card: signal(null),
    read: vi.fn(),
    dismissCard: vi.fn(),
  };

  it('carries the failure of a question after the notices, as the one alert, reachable', () => {
    const { model, repeat } = questionModel({ failure: { reason: 'lost' }, repeat: true });
    const drawn = draw(FloatingLine({ notices, question: model, failure: true }));
    expect(withClass(drawn, 'notice-float')).toHaveLength(1);
    expect(drawn.hosts.filter((host) => host.props['role'] === 'alert')).toHaveLength(1);
    expect(drawn.text.indexOf('атлас не записал перелёт')).toBeLessThan(
      drawn.text.indexOf('ответ не найден'),
    );
    // The click also schedules a focus move; no document here, so the timer is dropped unrun.
    vi.useFakeTimers();
    click(drawn.hosts.find((host) => host.text === 'Повторить'));
    vi.clearAllTimers();
    vi.useRealTimers();
    expect(repeat).toHaveBeenCalledOnce();
  });

  it('leaves the failure out when it is not floating, so the dock keeps its own', () => {
    const { model } = questionModel({ failure: { reason: 'lost' }, repeat: true });
    const drawn = draw(FloatingLine({ notices, question: model, failure: false }));
    expect(drawn.hosts.filter((host) => host.props['role'] === 'alert')).toHaveLength(0);
  });
});

describe('AskCorner with «Ответ»', () => {
  it('keeps «Спросить» and «Ответ» in one left-hand group', () => {
    const { model } = questionModel({});
    const answerButton = {
      lastAnswer: signal<AnsweredQuestion | null>(answered),
      windowOpen: signal(false),
      available: signal(true),
      openAnswer: vi.fn(),
    };
    const drawn = draw(AskCorner({ model, answerButton }));
    const group = withClass(drawn, 'question__left')[0];
    expect(group?.text).toBe('СпроситьОтвет');
  });
});

describe('Meter, version 1.4', () => {
  const base = (): MeterModel => ({
    stats: signal(null),
    measurement: signal({ state: 'idle' }),
    steady: signal({ state: 'idle' }),
    drawn: signal<DrawnFrame | null>(null),
    firstFrame: signal(null),
    light: signal(true),
    measure: vi.fn(),
    startSteady: vi.fn(),
    toggleLight: vi.fn(),
  });
  const tier = signal<'full' | 'simple' | null>('simple');

  it('has no fog button and no layers line until the game offers them', () => {
    const drawn = draw(Meter({ model: base(), tier }));
    expect(drawn.text).not.toContain('Туман ответа');
    expect(drawn.text).not.toContain('плотность');
  });

  it('holds the answer fog with «Туман ответа»', () => {
    const toggle = vi.fn();
    const held = signal(false);
    const model: MeterModel = { ...base(), fog: { held, toggle } };
    const drawn = draw(Meter({ model, tier }));
    const button = drawn.hosts.find((host) => host.text === 'Туман ответа');
    expect(button?.props['aria-pressed']).toBe(false);
    click(button);
    expect(toggle).toHaveBeenCalledOnce();
    held.value = true;
    const again = draw(Meter({ model, tier }));
    expect(again.hosts.find((host) => host.text === 'Туман ответа')?.props['aria-pressed']).toBe(true);
  });

  it('writes the buffer and the density of each layer', () => {
    const layers = signal([
      { layer: 'back' as const, width: 488, height: 1016, density: 1.25 },
      { layer: 'front' as const, width: 1170, height: 2436, density: 3 },
    ]);
    const drawn = draw(Meter({ model: { ...base(), layers }, tier }));
    expect(drawn.text).toContain('задний слой 488×1016 · плотность 1.25');
    expect(drawn.text).toContain('слой звёзд 1170×2436 · плотность 3.00');
  });

  it('writes nothing for a layers list that is still empty', () => {
    const drawn = draw(Meter({ model: { ...base(), layers: signal([]) }, tier }));
    expect(drawn.text).not.toContain('плотность');
  });
});
