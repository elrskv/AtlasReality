// Two stars to check the look of links with (task T61, plan F001 1.3): one card with 50 links and one with 10.
// The real data of `atlas_test` has no star with tens of ways. Both stand at the end of the route of question 2,
// so the sky shows them; their neighbours are made up here, deterministically (no random numbers).

import { FAMILIES, KNOWLEDGE, LINKS, type Family, type StubKnowledge, type StubLink } from './universe.ts';

/** The star with fifty links and the star with ten. */
export const HUB_MANY = 31;
export const HUB_FEW = 32;

type Entry = readonly [name: string, kind: string];

const MANY: readonly Entry[] = [
  ['Кинетическая энергия', 'concept'],
  ['Потенциальная энергия', 'concept'],
  ['Тепловая энергия', 'concept'],
  ['Электрическая энергия', 'concept'],
  ['Химическая энергия', 'concept'],
  ['Ядерная энергия', 'concept'],
  ['Солнечная энергия', 'natural_object'],
  ['Ветровая энергия', 'natural_object'],
  ['Гидроэнергетика', 'concept'],
  ['Геотермальная энергия', 'natural_object'],
  ['Биотопливо', 'artifact'],
  ['Нефть', 'natural_object'],
  ['Природный газ', 'natural_object'],
  ['Уголь', 'natural_object'],
  ['Аккумулятор', 'artifact'],
  ['Конденсатор', 'artifact'],
  ['Генератор', 'artifact'],
  ['Электродвигатель', 'artifact'],
  ['Паровая машина', 'artifact'],
  ['Турбина', 'artifact'],
  ['Закон сохранения энергии', 'concept'],
  ['Термодинамика', 'concept'],
  ['Энтропия', 'concept'],
  ['Механическая работа', 'concept'],
  ['Мощность', 'concept'],
  ['Джоуль', 'concept'],
  ['Калория', 'concept'],
  ['Киловатт-час', 'concept'],
  ['Альберт Эйнштейн', 'person'],
  ['Эмми Нётер', 'person'],
  ['Джеймс Джоуль', 'person'],
  ['Джеймс Уатт', 'person'],
  ['Промышленная революция', 'event'],
  ['Электростанция', 'artifact'],
  ['Атомная электростанция', 'artifact'],
  ['Термоядерный синтез', 'natural_object'],
  ['Тёмная энергия', 'natural_object'],
  ['Энергия связи', 'concept'],
  ['Фотон', 'natural_object'],
  ['Температура', 'concept'],
  ['Теплоёмкость', 'concept'],
  ['Трение', 'natural_object'],
  ['Гравитация', 'natural_object'],
  ['Импульс', 'concept'],
  ['Возобновляемые источники', 'concept'],
  ['Энергосбережение', 'concept'],
  ['Метаболизм', 'natural_object'],
  ['Аденозинтрифосфат', 'natural_object'],
  ['Топливный элемент', 'artifact'],
  ['Маховик', 'artifact'],
];

const FEW: readonly Entry[] = [
  ['Маятник', 'artifact'],
  ['Камертон', 'artifact'],
  ['Качели', 'artifact'],
  ['Такомский мост', 'event'],
  ['Колебательный контур', 'artifact'],
  ['Собственная частота', 'concept'],
  ['Музыкальный строй', 'concept'],
  ['Магнитный резонанс', 'natural_object'],
  ['Лазер', 'artifact'],
  ['Радиоприёмник', 'artifact'],
];

const ORDER: readonly Family[] = FAMILIES;
const LABELS: Readonly<Record<Family, string>> = {
  explanation: 'объясняется',
  application: 'применяется в',
  kinship_dispute: 'родственно',
  structure: 'входит в',
  history: 'связано с',
  cause: 'порождает',
};

/** Stars of the two hubs: ids 31 and 32, then their neighbours from 33 on (fifty, then ten). */
const hubs: readonly StubKnowledge[] = [
  { id: HUB_MANY, name: 'Энергия', kind: 'concept', largeAreas: ['physics'], generality: 760 },
  { id: HUB_FEW, name: 'Резонанс', kind: 'concept', largeAreas: ['physics'], generality: 190 },
].map((h) => ({ ...h, articleStart: `${h.name} — статья из выдуманного набора для разработки неба.` }));

const FIRST_NEIGHBOUR = 33;
const neighbourStars = (entries: readonly Entry[], from: number): StubKnowledge[] =>
  entries.map(([name, kind], i) => ({
    id: from + i,
    name,
    kind,
    largeAreas: ['physics'],
    generality: 40 + ((i * 37) % 420),
    articleStart: `${name} — статья из выдуманного набора для разработки неба.`,
  }));

const manyStars = neighbourStars(MANY, FIRST_NEIGHBOUR);
const fewStars = neighbourStars(FEW, FIRST_NEIGHBOUR + MANY.length);

const linksOf = (hub: number, stars: readonly StubKnowledge[]): StubLink[] =>
  stars.map((star, i) => {
    const family = ORDER[i % ORDER.length] ?? 'cause';
    return { from: hub, to: star.id, family, label: LABELS[family] };
  });

/** The made-up universe with the two hubs and their neighbours added. */
export const WORLD: readonly StubKnowledge[] = [...KNOWLEDGE, ...hubs, ...manyStars, ...fewStars];
export const WORLD_LINKS: readonly StubLink[] = [
  ...LINKS,
  ...linksOf(HUB_MANY, manyStars),
  ...linksOf(HUB_FEW, fewStars),
];
