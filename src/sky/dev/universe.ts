// A small made-up universe for the stand-in service (task T06). The repository is public: nothing here
// comes from the author's layer — the questions and answers are invented, the names are common knowledge.

export type Family = 'explanation' | 'application' | 'kinship_dispute' | 'structure' | 'history' | 'cause';

export interface StubKnowledge {
  readonly id: number;
  readonly name: string;
  readonly kind: string | null;
  readonly largeAreas: readonly string[];
  readonly generality: number;
  readonly articleStart: string | null;
}

export interface StubLink {
  readonly from: number;
  readonly to: number;
  readonly family: Family;
  readonly label: string;
}

export interface StubQuestion {
  readonly id: number;
  readonly question: string;
  readonly answer: string;
  readonly route: readonly number[];
  readonly next: readonly [string, string, string];
  readonly askedAt: string;
}

const k = (
  id: number,
  name: string,
  kind: string | null,
  areas: readonly string[],
  generality: number,
): StubKnowledge => ({
  id,
  name,
  kind,
  largeAreas: areas,
  generality,
  articleStart: kind === null ? null : `${name} — статья из выдуманного набора для разработки неба.`,
});

export const KNOWLEDGE: readonly StubKnowledge[] = [
  k(1, 'Свет', 'natural_object', ['Физика'], 732),
  k(2, 'Оптика', 'concept', ['Физика'], 540),
  k(3, 'Рэлеевское рассеяние', 'natural_object', ['Физика'], 76),
  k(4, 'Атмосфера Земли', 'natural_object', ['Науки о Земле'], 410),
  k(5, 'Цвет неба', 'natural_object', ['Науки о Земле'], 58),
  k(6, 'Длина волны', 'concept', ['Физика'], 380),
  k(7, 'Джон Уильям Стретт', 'person', ['Физика', 'История'], 120),
  k(8, 'Закат', 'natural_object', ['Науки о Земле'], 95),
  k(9, 'Фотосинтез', 'natural_object', ['Биология'], 470),
  k(10, 'Хлорофилл', 'natural_object', ['Биология', 'Химия'], 210),
  k(11, 'Лист', 'natural_object', ['Биология'], 260),
  k(12, 'Углекислый газ', 'natural_object', ['Химия'], 390),
  k(13, 'Кислород', 'natural_object', ['Химия'], 620),
  k(14, 'Хлоропласт', 'natural_object', ['Биология'], 140),
  k(15, 'Римская империя', 'place', ['История'], 900),
  k(16, 'Латынь', 'concept', ['Языки'], 650),
  k(17, 'Римское право', 'concept', ['Право', 'История'], 230),
  k(18, 'Октавиан Август', 'person', ['История'], 480),
  k(19, 'Акведук', 'artifact', ['Техника', 'История'], 110),
  k(20, 'Падение Западной Римской империи', 'event', ['История'], 260),
  k(21, 'Призма', 'artifact', ['Физика'], 90),
  k(22, 'Радуга', 'natural_object', ['Науки о Земле'], 180),
  k(23, 'Спектр', 'concept', ['Физика'], 300),
  k(24, 'Солнце', 'natural_object', ['Астрономия'], 880),
  k(25, 'Звёздный ветер', 'natural_object', ['Астрономия'], 70),
  k(26, 'Озоновый слой', 'natural_object', ['Науки о Земле'], 150),
  k(27, 'Романские языки', 'concept', ['Языки'], 240),
  k(28, 'Гай Юлий Цезарь', 'person', ['История'], 700),
  k(29, 'Устричный гриб', 'natural_object', ['Биология'], 12),
  k(30, 'Нить знаний', null, [], 0),
];

const link = (from: number, to: number, family: Family, label: string): StubLink => ({
  from,
  to,
  family,
  label,
});

export const LINKS: readonly StubLink[] = [
  link(5, 3, 'explanation', 'объясняется'),
  link(5, 4, 'structure', 'возникает в'),
  link(5, 8, 'kinship_dispute', 'родственно'),
  link(5, 6, 'cause', 'зависит от'),
  link(3, 7, 'history', 'открыл'),
  link(3, 6, 'cause', 'зависит от'),
  link(3, 1, 'structure', 'происходит со'),
  link(1, 2, 'application', 'изучает'),
  link(1, 23, 'structure', 'состоит из'),
  link(1, 24, 'history', 'источник'),
  link(23, 21, 'application', 'получают'),
  link(23, 22, 'kinship_dispute', 'родственно'),
  link(9, 10, 'structure', 'нуждается в'),
  link(9, 12, 'cause', 'потребляет'),
  link(9, 13, 'application', 'даёт'),
  link(10, 14, 'structure', 'находится в'),
  link(14, 11, 'structure', 'находится в'),
  link(9, 1, 'cause', 'питается'),
  link(15, 16, 'structure', 'говорила на'),
  link(15, 17, 'application', 'создала'),
  link(15, 18, 'history', 'первый император'),
  link(15, 19, 'application', 'строила'),
  link(15, 20, 'history', 'закончилась'),
  link(16, 27, 'application', 'дала начало'),
  link(18, 28, 'kinship_dispute', 'наследник'),
  link(24, 25, 'cause', 'испускает'),
  link(4, 26, 'structure', 'содержит'),
];

export const QUESTIONS: readonly StubQuestion[] = [
  {
    id: 1,
    question: 'Почему небо голубое?',
    answer: 'Воздух рассеивает короткие волны солнечного света сильнее длинных — синий виден со всех сторон.',
    route: [24, 1, 3, 6, 4, 5],
    next: ['Почему закат красный?', 'Что такое длина волны?', 'Какого цвета небо на Марсе?'],
    askedAt: '2026-12-01T10:00:00Z',
  },
  {
    id: 2,
    question: 'Как растения едят свет?',
    answer: 'В хлоропластах свет расщепляет воду, и его энергия идёт на сборку сахара из углекислого газа.',
    route: [1, 9, 10, 14, 12, 13],
    next: ['Почему листья зелёные?', 'Откуда в воздухе кислород?', 'Едят ли свет грибы?'],
    askedAt: '2026-12-02T10:00:00Z',
  },
  {
    id: 3,
    question: 'Что Рим оставил после себя?',
    answer: 'Язык, право и дороги: латынь стала романскими языками, римское право — основой многих кодексов.',
    route: [15, 18, 16, 27, 17, 19],
    next: ['Почему пал Рим?', 'Кто такой Цезарь?', 'Как работали акведуки?'],
    askedAt: '2026-12-03T10:00:00Z',
  },
];

/** Knowledge with a card; the rest have only the article start and ways from the fog. */
export const WITH_CARD: ReadonlySet<number> = new Set([1, 3, 5, 9, 15]);
