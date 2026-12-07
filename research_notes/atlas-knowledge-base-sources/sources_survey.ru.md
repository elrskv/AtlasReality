# Открытые источники для наполнения базы знаний (русский — основной язык)

Дата сбора: 7 декабря 2026. Все размеры — из листингов и документации, большие файлы не скачивались. Пометка «(память)» означает: известно по прежним знаниям, в этой сессии по источнику не перепроверено — такие утверждения вынесены в «Пробелы». Оценки времени обработки — мои расчёты, не замеры.

## 1. Wikidata: полный дамп и способы взять только нужное

### Takeaway
Полный дамп Wikidata на декабрь 2026 — 104 ГБ (JSON bz2) / 158 ГБ (JSON gz), ~124 млн сущностей, выходит еженедельно, CC0; на одном ПК его можно профильтровать потоком, но это десятки часов и почти весь свободный диск. Для задачи «паспорт + тип для ~1,83 млн статей рувики» полный дамп не обязателен: реальные обходные пути — truthy-дамп (44 ГБ bz2), публичный QLever, пакетный API по 50 сущностей, или Cirrus-дамп рувики (11,5 ГБ, уже содержит QID). Готового официального «лёгкого» среза (только метки+P31) Викимедиа не публикует.

### Cited Findings

**Размеры и состав дампов (листинг от 2–4 декабря 2026)**
- `latest-all.json.bz2` — 104 191 333 713 байт (≈97,0 ГиБ), 02.12.2026; `latest-all.json.gz` — 157 553 147 876 байт (≈146,7 ГиБ), 02.12.2026 — [dumps.wikimedia.org/wikidatawiki/entities](https://dumps.wikimedia.org/wikidatawiki/entities/)
- `latest-truthy.nt.bz2` — 43 814 898 953 байт (≈40,8 ГиБ), 04.12.2026; `latest-truthy.nt.gz` — 72 117 069 080 байт (≈67,2 ГиБ) — [там же](https://dumps.wikimedia.org/wikidatawiki/entities/)
- `latest-all.ttl.bz2` — 126 787 489 741 байт; `latest-all.ttl.gz` — 155 596 079 631; `latest-all.nt.bz2` — 197 749 428 518; `latest-all.nt.gz` — 255 943 785 441; лексемы JSON bz2 — 497 650 322 байт — [там же](https://dumps.wikimedia.org/wikidatawiki/entities/)
- В каталоге по три датированных папки в неделю (напр. 20261130, 20261202, 20261204) — т.е. JSON, полный RDF и truthy/лексемы выходят раз в неделю каждый, в разные дни — [там же](https://dumps.wikimedia.org/wikidatawiki/entities/)
- Для сравнения: дамп `wikidata-20240101-all.json.gz` был 130,53 ГиБ (рост ≈12% за три года); JSON-дамп — одна сущность на строку, порядок не гарантирован; дампы еженедельные; для распаковки на Windows рекомендуют Bzip2, на *nix — lbzip2, pbzip2 не рекомендуют — [Wikidata:Database download](https://www.wikidata.org/wiki/Wikidata:Database_download) (страница правилась 9 апреля 2026)
- Truthy-дамп: только NTriples, прямые значения (`wdt:`) утверждений лучшего ранга, без квалификаторов и ссылок на источники — [Wikidata:Database download](https://www.wikidata.org/wiki/Wikidata:Database_download)
- Число «content pages» в Wikidata — 124 265 041, всего страниц 130 108 910 (на момент запроса 07.12.2026) — [Special:Statistics](https://www.wikidata.org/wiki/Special:Statistics)
- Лицензия: структурированные данные основного пространства, свойств, лексем — CC0 — [Wikidata:Database download](https://www.wikidata.org/wiki/Wikidata:Database_download)
- Зеркала/торренты: страница называет торрент на academictorrents.com (для дампа 2024-01-01) и архив старых дампов на Internet Archive — [Wikidata:Database download](https://www.wikidata.org/wiki/Wikidata:Database_download)
- XML-дамп `wikidatawiki-latest-pages-articles.xml.bz2` — 180 380 208 061 байт (05.12.2026); XML объявлен нестабильным интерфейсом — брать его незачем — [dumps.wikimedia.org/wikidatawiki/latest](https://dumps.wikimedia.org/wikidatawiki/latest/), [Database download](https://www.wikidata.org/wiki/Wikidata:Database_download)

**SQL-таблицы Wikidata (дамп 20261201 / latest от 04.12.2026)**
- `wb_items_per_site.sql.gz` — 1 925 026 161 байт (≈1,8 ГБ): соответствие «элемент ↔ статья в каждом вики» — [wikidatawiki/latest](https://dumps.wikimedia.org/wikidatawiki/latest/)
- `page_props.sql.gz` — 1 577 611 630 байт; `page.sql.gz` — 3 656 005 472; `pagelinks.sql.gz` — 9 634 143 613; `wbc_entity_usage.sql.gz` — 121 318 060; `wb_property_info.sql.gz` — 250 564; `redirect.sql.gz` — 37 636 034 — [wikidatawiki/latest](https://dumps.wikimedia.org/wikidatawiki/latest/)
- Таблицы хранилища терминов `wbt_*` (метки/описания/алиасы в SQL) в просмотренных частях листингов `latest/` и `20261201/` НЕ найдены; найдены только `wb_changes_subscription`, `wb_items_per_site`, `wb_property_info`, `wbc_entity_usage`, `wbs_propertypairs` — [wikidatawiki/latest](https://dumps.wikimedia.org/wikidatawiki/latest/), [wikidatawiki/20261201](https://dumps.wikimedia.org/wikidatawiki/20261201/). Оговорка: листинги читались двумя фрагментами, последние ~3 тыс. символов страницы 20261201 не просмотрены — вывод «`wbt_*` не публикуются» вероятен, но не окончателен.
- На стороне рувики: `ruwiki-latest-wbc_entity_usage.sql.gz` — 664 700 112 байт (03.12.2026) — [ruwiki/latest](https://dumps.wikimedia.org/ruwiki/latest/). (Это журнал «какая страница использует какой аспект какой сущности», типа узла там нет.)

**Wikidata Query Service (WDQS)**
- Граф разделён 9 мая 2025: основной — `query.wikidata.org` (всё, кроме научных статей), научный — `query-scholarly.wikidata.org` (сущности с P31 = scholarly article Q13442814 и родственные); общий legacy-эндпоинт `query-legacy-full.wikidata.org` был доступен до декабря 2025; запросы через оба графа требуют федерации. Весь граф — «более 16 млрд триплетов, +~1 млрд в год» — [WDQS graph split](https://www.wikidata.org/wiki/Wikidata:SPARQL_query_service/WDQS_graph_split)
- Лимиты публичного эндпоинта: таймаут запроса 60 с; на клиента (User-Agent + IP) 60 с процессорного времени в каждые 60 с; 30 ошибочных запросов в минуту; 5 параллельных запросов на IP; при превышении — HTTP 429 с `Retry-After`, при игнорировании — временный бан; без осмысленного User-Agent могут блокировать — [WDQS User Manual](https://www.mediawiki.org/wiki/Wikidata_Query_Service/User_Manual)
- Идёт смена бэкенда: v2 доступен на `query-next.wikidata.org`; v1 (Blazegraph) обещан «до июня 2027», возможна деградация с февраля 2027; v2 не поддерживает многие расширения Blazegraph, сервис меток (`wikibase:label`) в v2 поддержан. Название нового движка на странице не указано — [WDQS User Manual](https://www.mediawiki.org/wiki/Wikidata_Query_Service/User_Manual)
- Официальная рекомендация: WDQS не для очень больших выборок — для них дампы — [Wikidata:Data access](https://www.wikidata.org/wiki/Wikidata:Data_access)

**API**
- Action API: полные JSON «до 50 сущностей за запрос»; для массового чтения считается неподходящим; требуются User-Agent, `maxlag`, остановка на 429 — [Wikidata:Data access](https://www.wikidata.org/wiki/Wikidata:Data_access)
- Wikibase REST API: в разработке, размер пакета на странице не указан, «не для больших выборок» — [Wikidata:Data access](https://www.wikidata.org/wiki/Wikidata:Data_access)
- `Special:EntityData/Q….json` с `?flavor=simple` (только truthy) или `?flavor=dump` — для известных ID, «не для больших объёмов» — [Wikidata:Data access](https://www.wikidata.org/wiki/Wikidata:Data_access)

**QLever**
- Публичный эндпоинт с полным Wikidata: `https://qlever.dev/wikidata`; набор ~21 млрд триплетов; индекс ~500 ГБ; индексация ~5 ч и ~20 ГБ RAM на AMD Ryzen 9 9950X (16 ядер, 128 ГБ RAM); диска при сборке нужно до 2× размера индекса. Про готовые скачиваемые индексы в документации ничего нет — [docs.qlever.dev/use-cases](https://docs.qlever.dev/use-cases/)
- Сторонний готовый урезанный индекс: GRASP публикует prebuilt-индекс над Wikidata ~15 ГБ (это индекс для entity linking, не полный граф) — [GRASP Entity Linking](https://ad-publications.cs.uni-freiburg.de/grasp/entity-linking) (по сниппету поиска, страницу не открывал)

**Инструменты выборки подмножеств**
- На официальной странице перечислены: WDumper (wdumps.toolforge.org, сторонний, делает фильтрованные RDF-дампы по запросу), WDSub (Scala, ShEx), simple-wikidata-db, qwikidata (Python), wd2sql (Rust: JSON-дамп → индексированный SQLite, «~на 90% меньше»), JsonDumpReader (PHP), tozd/go/mediawiki (Go) — [Wikidata:Database download](https://www.wikidata.org/wiki/Wikidata:Database_download)
- Сравнение WDSub, KGTK, WDumper и WDF (wikibase-dump-filter): точность всех >95%, быстрее всех WDF, гибче всех WDSub — [Semantic Web Journal, 2023](https://www.semantic-web-journal.net/content/wikidata-subsetting-approaches-tools-and-evaluation)
- WDumper — общественный инструмент, команда Викимедиа его не сопровождает; в 2026 открыта задача изучить, как им пользуются — [Phabricator T414785](https://phabricator.wikimedia.org/T414785) (по сниппету)
- Wikidata5M: 4 594 485 сущностей, 822 отношения, ~20,6 млн триплетов; файлы 160–991 МБ; дата исходного дампа и лицензия на странице не указаны — [Wikidata5M](https://deepgraphlearning.github.io/project/wikidata5m)

**Wikimedia Enterprise и Hugging Face**
- Бесплатный аккаунт Enterprise: до 50 000 On-demand запросов, 30 скачиваний снапшотов и 1 500 чанков в месяц; 10 запросов/с; снапшоты для бесплатных обновляются раз в месяц (ежедневно/еженедельно — платно) — [Enterprise docs](https://enterprise.wikimedia.com/docs/), [Enterprise products](https://enterprise.wikimedia.com/products); в более старом посте блога фигурирует 5 000 запросов — устаревшее — [Enhanced free API](https://enterprise.wikimedia.com/blog/enhanced-free-api/)
- Enterprise для Wikidata покрывает только основной граф (QID), бета — [Wikidata:Data access](https://www.wikidata.org/wiki/Wikidata:Data_access)
- `wikimedia/structured-wikipedia` на Hugging Face: ТОЛЬКО английский и французский (русского нет); 10 468 881 строк, 44,42 ГиБ Parquet; поля `abstract`, `description`, `main_entity` (QID), `infoboxes`, `sections`; CC BY-SA 4.0; «ранняя бета», расписания обновлений нет; на карточке «extracted 13 May 2026» — [HF dataset card](https://huggingface.co/datasets/wikimedia/structured-wikipedia)

### Inferences
- Нужное подмножество мало: 99,4% из 1,84 млн статей уже имеют QID (данные автора), т.е. требуется ~1,83 млн сущностей из 124 млн (~1,5%). Полный дамп ради этого — стрельба из пушки.
- Варианты по возрастанию цены (оценки, не замеры):
  1. **QLever (`qlever.dev/wikidata`)**: один-несколько SPARQL-запросов «все элементы с сайтлинком ruwiki + P31 + P279 + метка/описание/алиасы ru», выгрузка TSV. Вероятно минуты–десятки минут, 0 ГБ скачивания. Риск: сторонний академический сервис без гарантий, лимиты выгрузки не проверены.
  2. **WDQS**: то же пачками `VALUES` по несколько сотен QID; при таймауте 60 с и 5 параллельных — тысячи запросов, часы. Научный сплит задаче не мешает (научные статьи не нужны).
  3. **Action API `wbgetentities`** по 50 ID: ~36,6 тыс. запросов на 1,83 млн сущностей; при 1–2 запросах/с — 5–10 часов. Минус: утверждения нельзя отфильтровать до P31/P279, приходит всё.
  4. **Truthy NT** (72 ГБ gz / 44 ГБ bz2): построчный фильтр (grep-подобный) по предикатам `wdt:P31`, `wdt:P279`, `rdfs:label`/`schema:description`/`skos:altLabel` с `@ru`, `schema:about` для ru.wikipedia. Потоково, без распаковки на диск; оценка 2–6 часов на старом i7, RAM — мегабайты. Скачивание 44–72 ГБ помещается в 100–200 ГБ свободного места.
  5. **Полный JSON** (104 ГБ bz2): потоковый разбор 124 млн JSON-объектов; оценка 8–15 ч с lbzip2 и многопоточным парсером (.NET `System.Text.Json`/Rust), 30+ ч на однопоточном Python. Занимает больше половины свободного диска. Даёт всё, включая квалификаторы и источники, — для паспорта избыточно.
  6. **Свой QLever/Blazegraph**: индекс ~500 ГБ — на данной машине не помещается. Исключено.
- `wb_items_per_site` (1,8 ГБ) + `page_props` Wikidata дают связку QID↔статья, но ни меток, ни P31 — т.е. SQL-дампы Wikidata сами по себе тип узла не дают (особенно если `wbt_*` действительно не публикуются).
- Wikidata как «паспорт и тип» и Wikidata как «граф для навигации» — разные вопросы: первое берётся дёшево и под CC0; второе, по прежней пробе автора, слабое. Эти находки не противоречат друг другу.
- Еженедельный цикл дампов для персонального инструмента избыточен: достаточно разовой загрузки и редких обновлений; точечное освежение — через API.

### Gaps
- Размер несжатого JSON-дампа в 2026 официально не найден ((память): порядка 1,5–2 ТБ).
- Доля научных статей среди 124 млн элементов и точное число триплетов основного графа после сплита — не найдены ((память): научные статьи — около трети элементов).
- Не подтверждено по первоисточнику, что truthy-дамп содержит метки, описания и сайтлинки ((память): содержит) — проверить на первых мегабайтах файла перед тем, как строить на нём план.
- Лимиты выгрузки публичного QLever (размер результата, таймаут) и его SLA — не проверены.
- Текущая работоспособность WDumper и статус KGTK в 2025–2026 — не подтверждены; замеров «полный дамп на настольном ПК за N часов» в свежих источниках не нашёл.
- Точный лимит пакета в Wikibase REST API не найден (на странице Data access не указан).
- Содержат ли Enterprise-снапшоты рувики поле типа/описания и доступны ли Structured Contents снапшоты бесплатно — источники расходятся (docs: «бесплатно в бете»; products: «для платных»). Требует регистрации аккаунта — не проверялось.

## 2. Источники на стороне Википедии, несущие тип или описание без Wikidata

### Takeaway
Самый плотный единый источник — Cirrus-дамп рувики: 11,5 ГБ (22 файла bz2), еженедельно, с 2026 года в новом каталоге и разбит на шарды. Тип узла без Wikidata приближённо выводится из имени шаблона-карточки (`templatelinks`, 591 МБ) и категорий; реальные переходы читателей есть в clickstream для рувики (78 МБ за месяц, CC0); оценок качества/важности в дампах рувики нет.

### Cited Findings
- Cirrus-дампы переехали: старый каталог `other/cirrussearch/` заморожен (последний дамп 20251229, файл `DEPRECATED.txt` от 07.01.2026); причина — еженедельный дамп стал занимать 7–8 дней; новый конвейер публикует полный дамп ~через 12 часов и режет его на шарды — [DEPRECATED.txt](https://dumps.wikimedia.org/other/cirrussearch/DEPRECATED.txt)
- Новый каталог: `https://dumps.wikimedia.org/other/cirrus_search_index/`, еженедельные папки (20261108 … 20261206), внутри — подкаталоги `index_name=<wiki>_<content|general>/` — [cirrus_search_index](https://dumps.wikimedia.org/other/cirrus_search_index/), [20261206](https://dumps.wikimedia.org/other/cirrus_search_index/20261206/)
- `ruwiki_content` от 06.12.2026: 22 файла `ruwiki_content-20261206-000NN.json.bz2` по ~520 МБ, всего 11 491 557 723 байт (≈11,5 ГБ) — [index_name=ruwiki_content](https://dumps.wikimedia.org/other/cirrus_search_index/20261206/index_name=ruwiki_content/)
- SQL-таблицы рувики (03.12.2026): `templatelinks` — 590 782 401 байт; `page_props` — 62 196 533; `pagelinks` — 943 599 797; `linktarget` — 246 661 533; `categorylinks` — 348 720 841; `category` — 12 421 885; `langlinks` — 330 097 697; `geo_tags` — 12 706 210; `redirect` — 39 560 761; `page` — 318 122 024; `flaggedpages` — 45 980 928; `flaggedrevs` — 989 120 218; `pages-articles.xml.bz2` — 6 080 226 024; multistream — 6 278 415 487 — [ruwiki/latest](https://dumps.wikimedia.org/ruwiki/latest/)
- Файлов `page_assessments` и `abstract` в листинге рувики не найдено — [ruwiki/latest](https://dumps.wikimedia.org/ruwiki/latest/)
- Clickstream: покрывает рувики (исходный readme называет en, ru, de, es, ja; фактически в ноябре 2026 — 40 языков); ежемесячно; пары (referer, resource) из логов запросов; CC0 — [clickstream readme](https://dumps.wikimedia.org/other/clickstream/readme.html), [2026-11](https://dumps.wikimedia.org/other/clickstream/2026-11/)
- `clickstream-ruwiki-2026-11.tsv.gz` — 78 299 209 байт (для сравнения enwiki — 440 880 628, dewiki — 63 818 182); архив с 2017-11 по 2026-11, 109 месяцев — [clickstream/2026-11](https://dumps.wikimedia.org/other/clickstream/2026-11/), [clickstream](https://dumps.wikimedia.org/other/clickstream/)
- Просмотры (`pageview_complete`): суточные bz2-файлы по всем проектам сразу, в строке — код вики, заголовок, page ID, суточный итог и почасовые счётчики; данные с декабря 2007; CC0; фильтрации по проекту на стороне сервера нет — [pageview_complete readme](https://dumps.wikimedia.org/other/pageview_complete/readme.html)
- Короткие описания: в английской Википедии локальные short description и описания Wikidata ведутся раздельно, встроенный откат к Wikidata там отклонён — [WP:WPSD](https://www.wikipedia.org/wiki/Wikipedia:WPSD), [Community Wishlist W515](https://meta.wikimedia.org/wiki/Community_Wishlist/W515). Цифр покрытия для рувики не найдено.
- Тексты Википедии — CC BY-SA 4.0 (так помечен и производный набор Викимедиа) — [HF structured-wikipedia](https://huggingface.co/datasets/wikimedia/structured-wikipedia)

### Inferences
- **Cirrus-дамп — лучший кандидат на «одним файлом»**: по описанию из постановки задачи в документе есть `wikibase_item`, `templates`, `category`, `opening_text`, `text`, `incoming_links`, `popularity_score`. Тогда один проход по 11,5 ГБ даёт QID, шаблоны (→ тип), категории, вводный абзац (→ сырьё для описания), число входящих ссылок и популярность. Обработка: bz2-поток + JSON построчно; оценка 1–3 часа на старом i7, диск ~12 ГБ. Скрипты под старый формат (один файл `ruwiki-YYYYMMDD-cirrussearch-content.json.gz`) нужно переписать под шарды bz2.
- **Тип из шаблонов-карточек**: `templatelinks` + уже скачанный `linktarget` дают для каждой статьи список шаблонов; имя карточки («Персона», «НП», «Музыкальный альбом»…) — сильный признак вида. Нужна ручная таблица «шаблон → вид» на несколько сотен самых частых шаблонов; покрытие неизвестно (статьи без карточки — скорее всего как раз понятия и теории, т.е. самая нужная часть). Проверяется локально за минуты.
- **Короткие описания рувики**: покрытие можно посчитать самим по уже скачанному `page_props` (строки с `pp_propname = 'wikibase-shortdesc'`); если их мало — описание всё равно придётся брать из Wikidata или из первого предложения статьи.
- **Clickstream — готовая «мера силы связи»**, причём поведенческая, а не редакторская: хорошо лечит шум навигационных шаблонов в 154 млн сырых ссылок (по навбоксам почти не кликают). 78 МБ в месяц; сложив 12–24 месяца, можно сгладить пороговое отсечение редких пар. Обработка — секунды.
- Оценки качества рувики (избранные/хорошие статьи) доступны косвенно — через категории и `flaggedpages` (это патрулирование, не качество); отдельной таблицы оценок нет.
- Просмотры: суточные файлы общие для всех проектов, поэтому год статистики — сотни файлов; для ранжирования проще взять `popularity_score` из Cirrus.

### Gaps
- Состав полей Cirrus-документа в новом формате (2026) по документации не перепроверен — список полей взят из постановки задачи; проверить на первом шарде (520 МБ).
- Размер `ruwiki_general` и `wikidatawiki_content` в новом каталоге не смотрел.
- Покрытие локальными короткими описаниями в рувики — данных не найдено.
- Формат и порог clickstream ((память): столбцы prev, curr, type, n; пары с менее чем 10 переходами за месяц отброшены) — по первоисточнику не перепроверено.
- Списки Vital Articles («Статьи, которые должны быть во всех Википедиях», уровни 1–5 в англовики) — не исследованы; (память): это вики-страницы без дампа, список Meta ~1 000, расширенный ~10 000, enwiki уровень 5 ~50 000; извлекаются через API/pagelinks.
- Расширение PageAssessments в рувики: отсутствие файла в дампе согласуется с тем, что оно там не включено, но напрямую это не проверено.

## 3. Альтернативы и дополнения

### Takeaway
Полноценной альтернативы связке «Википедия + Wikidata» для русскоязычного паспорта узла нет: DBpedia и YAGO сами производны от Википедии/Wikidata и беднее по русскому, ConceptNet даёт типизированные «житейские» связи, но про слова, а не про энциклопедические понятия, и заморожен; BabelNet и БРЭ закрыты лицензией. Полезные дополнения — узкие: YAGO 4.5 как чистая таксономия типов, OpenAlex Topics как карта наук, GeoNames/MusicBrainz/Open Library для не-понятий.

### Cited Findings
- **YAGO 4.5**: 49 млн сущностей, 109 млн фактов; построен на Wikidata; Turtle + RDF*; состав: схема (верхняя таксономия, SHACL), полная таксономия классов, факты о сущностях с английской Википедией, «факты вне Википедии», мета; CC BY-SA — [yago-knowledge.org](https://yago-knowledge.org/downloads/yago-4-5)
- Файлы YAGO 4.5: `yago-4.5.0.2.zip` — 12 362 922 810 байт (09.04.2024); `yago-4.5.0.2-tiny.zip` — 200 800 361; `yago-entities.jsonl.zip` — 151 748 600 (03.02.2026) — последняя версия данных 2024 года — [yago-knowledge.org/data/yago4.5](https://yago-knowledge.org/data/yago4.5/)
- YAGO 4 в QLever: ~2,5 млрд триплетов, индексация ~4 ч, ~10 ГБ RAM (на 16-ядерной машине со 128 ГБ) — [docs.qlever.dev](https://docs.qlever.dev/use-cases/)
- **DBpedia**: набор в QLever ~845 млн триплетов, индексация ~20 мин; официальный SPARQL — databus.dbpedia.org/sparql — [docs.qlever.dev](https://docs.qlever.dev/use-cases/). Типы — артефакт `mappings/instance-types` на Databus, примеры в руководстве — версии до 2021.12.01 — [Databus download guide](https://dbpedia.gitbook.io/databus/guides/data-download-guide). Последний найденный датированный релиз-снапшот — 2022-03 — [dbpedia.org blog archive](https://www.dbpedia.org/blog/tag/dbpedia-databus). Извлечение для русского выполнялось (старая ветка форума) — [DBpedia forum](https://forum.dbpedia.org/t/dbpedia-in-russian/385). Страница артефакта на Databus при запросе не отрисовалась («no datasets associated») — [databus instance-types](https://databus.dbpedia.org/dbpedia/mappings/instance-types)
- **ConceptNet**: русский — один из 10 «основных» языков, словарь 680 205 терминов (для сравнения: fr 3 023 144, en 1 803 873, de 825 741) — [ConceptNet wiki: Languages](https://github.com/commonsense/conceptnet5/wiki/Languages). Лицензия CC BY-SA 4.0 — [conceptnet.io](https://conceptnet.io). Зеркало на HF: 34 074 917 строк, ~1,28 ГБ — [HF conceptnet5](https://huggingface.co/datasets/conceptnet5/blob/main/README.md). Сырые данные 5.7 на Zenodo — 24,6 ГБ; последняя запись там — версия 5.8 от 3 апреля 2020 — [Zenodo 2579347](https://zenodo.org/records/2579347), [Zenodo 3739540](https://zenodo.org/records/3739540)
- **BabelNet**: собственная некоммерческая лицензия (элементы BY-NC-SA); права не действуют для тех, кто не является исследовательской организацией; копии и производные можно делать доступными только исследовательским организациям — [BabelNet license](https://babelnet.org/full-license)
- **OpenAlex**: Concepts (~65 000, 6 уровней) объявлены устаревшими и не сопровождаются; замена — Topics (~4 500, 4 уровня); данные CC0; в 2026 продолжаются изменения схемы (ключевые слова переведены в `legacy_keywords` 05.10.2026; для тем рекомендована полная перезагрузка со снапшота 14.10.2026) — [OpenAlex deprecations](https://developers.openalex.org/guides/deprecations), [Concepts (deprecated)](https://help.openalex.org/data/concepts/), [Topics](https://help.openalex.org/data/topics/)
- **Большая российская энциклопедия (bigenc.ru)**: в подвале сайта — материалы только для личного использования, без дальнейшего воспроизведения; «все права защищены» (2022–2025) — [bigenc.ru](https://bigenc.ru/p/knowledge-areas) (по сниппету поиска). О прекращении обновления в 2024 и ликвидации АНО с передачей материалов «Рувики» сообщают только вторичные источники (сама «Рувики») — [ruwiki.ru: БРЭ (портал)](https://ru.ruwiki.ru/wiki/%D0%91%D0%BE%D0%BB%D1%8C%D1%88%D0%B0%D1%8F_%D1%80%D0%BE%D1%81%D1%81%D0%B8%D0%B9%D1%81%D0%BA%D0%B0%D1%8F_%D1%8D%D0%BD%D1%86%D0%B8%D0%BA%D0%BB%D0%BE%D0%BF%D0%B5%D0%B4%D0%B8%D1%8F_(%D0%BF%D0%BE%D1%80%D1%82%D0%B0%D0%BB)) — не подтверждено официально
- **Рувики (форк)**: создана копированием ~1,9 млн статей русской Википедии; лицензия контента CC BY-SA 4.0 (по карточке в англовики) — [Ruwiki (Wikipedia fork)](https://en.wikipedia.org/wiki/Ruwiki_(Wikipedia_fork)); 2,131 млн статей на июнь 2025 — [ComNews](https://www.comnews.ru/content/239901/2025-06-27/2025-w26/1010/ruviki-narabotala-2131-mln-statey). Публичных дампов не найдено.
- **GeoNames**: `allCountries.zip` — 403 МБ, `alternateNamesV2.zip` — 196 МБ, `RU.zip` — 15 МБ (все от 07.12.2026); ежедневные файлы изменений; CC BY 4.0; тип объекта — классы A/H/L/P/R/S/T/U/V и коды признаков — [download.geonames.org](https://download.geonames.org/export/dump/)
- **Open Library**: ежемесячные дампы TSV+JSON: издания 9,2 ГБ, произведения 2,9 ГБ, авторы 0,5 ГБ, всё вместе 12,4 ГБ; есть новый дамп соответствий с Wikidata (~700 МБ); лицензия на странице дампов не указана — [openlibrary.org/developers/dumps](https://openlibrary.org/developers/dumps)
- **MusicBrainz**: ядро (`mbdump.tar.bz2`) — CC0; производные/правки/статистика — CC BY-NC-SA 3.0; формат — дамп PostgreSQL, есть репликация (mbslave); размеры на странице не указаны — [MusicBrainz Database/Download](https://musicbrainz.org/doc/MusicBrainz_Database/Download)

### Inferences
- **Тип узла**: кроме Wikidata P31, его дают только (а) шаблоны-карточки Википедии, (б) YAGO (очищенная таксономия поверх того же P31/P279, но с опозданием на 2+ года и привязкой к английской Википедии), (в) DBpedia instance-types (по сути те же карточки, пропущенные через ручные маппинги; актуальность под вопросом). То есть «альтернативы Wikidata для типа» в итоге сводятся либо к Wikidata, либо к карточкам. Честный вывод: спорной может быть Wikidata как источник связей, но как источник типа у неё нет равноценной замены.
- **YAGO 4.5 полезен не как данные, а как готовая схема**: верхняя таксономия (несколько десятков–сотен классов уровня schema.org) — хороший образец для отображения тысяч значений P31 в 10–20 «видов» атласа. Tiny-архив 200 МБ достаточен для знакомства.
- **ConceptNet**: 680 тыс. русских терминов и типизированные отношения (причина, использование, часть-целое) — ровно те типы связей, которых не хватило в Wikidata; но узлы — слова/фразы из Викисловаря и краудсорсинга, не энциклопедические понятия, привязки к QID нет, проект не обновлялся с 2019–2020. Годится разве что как пробный слой подсказок, не как основа.
- **OpenAlex Topics**: 4 500 тем в 4 уровнях — компактная карта наук, пригодная как «области» для научной части графа; только наука, названия по-английски, схема в 2025–2026 нестабильна. Concepts (65 тыс., привязаны к Wikidata) формально удобнее, но заброшены.
- **БРЭ и BabelNet** — исключаются по лицензии даже для будущей публичной версии. Для сугубо личного чтения БРЭ могла бы служить эталоном проверки, но массовое извлечение — вне условий сайта.
- **Рувики-форк** не добавляет ничего сверх русской Википедии для паспорта узла (та же база 2023 года + правки), при отсутствии дампов и Wikidata-привязки.
- **GeoNames/MusicBrainz/Open Library** нужны, только если атлас захочет больше мест/альбомов/книг, чем есть в Википедии; у автора обратная проблема (людей и деревень и так слишком много). Все три связываются с Wikidata через внешние идентификаторы, обрабатываются на ПК за минуты–час.

### Gaps
- Текущее состояние DBpedia в 2025–2026 (дата последнего снапшота, наличие и размер русских instance-types, жив ли русский чаптер) подтвердить не удалось: Databus не отрисовался, поиск вернул материалы до 2022 года.
- Есть ли в YAGO 4.5 русские метки — на странице не сказано ((память): есть rdfs:label на многих языках, идентификаторы — по английской Википедии).
- Число русских рёбер ConceptNet и распределение по типам отношений — не найдено (есть только число терминов).
- OpenAlex: размер снапшота и детали перехода на новую кодовую базу («Walden», 2025) не найдены; язык названий тем не проверен.
- Не исследованы (только по памяти, без источников): **Викисловарь** (русский раздел — дампы там же на dumps.wikimedia.org; структурированные выжимки — kaikki.org/wiktextract; CC BY-SA); **УДК** (сводка ~2 600 классов открыта под CC BY-SA, полные таблицы платные); **LCSH** (выгрузка id.loc.gov, общественное достояние, только английский); **ГРНТИ/ББК** (статус лицензий неясен); **Wikifunctions/Abstract Wikipedia** (данных для наполнения не дают — по-видимому, нерелевантно); **KGTK** (статус сопровождения).
- Лицензия дампов Open Library и размеры дампов MusicBrainz — на просмотренных страницах не указаны.

## 4. Посильность для одного настольного ПК (старый i7, ~32 ГБ RAM, SSD, 100–200 ГБ свободно)

### Takeaway
Всё, кроме собственного SPARQL-движка над полным Wikidata, обрабатывается потоково на таком ПК; узкое место — не память, а диск и часы распаковки. Реалистичный «дешёвый» комплект (Cirrus рувики + clickstream + templatelinks + выборка из Wikidata через QLever/API или truthy) укладывается в 15–90 ГБ скачивания и один вечер–сутки обработки.

### Cited Findings
- Объёмы скачивания: Wikidata JSON bz2 104,2 ГБ; truthy bz2 43,8 ГБ / gz 72,1 ГБ — [wikidatawiki/entities](https://dumps.wikimedia.org/wikidatawiki/entities/); Cirrus рувики 11,5 ГБ — [cirrus_search_index](https://dumps.wikimedia.org/other/cirrus_search_index/20261206/index_name=ruwiki_content/); templatelinks 0,59 ГБ, wbc_entity_usage 0,66 ГБ — [ruwiki/latest](https://dumps.wikimedia.org/ruwiki/latest/); clickstream рувики 78 МБ/мес — [clickstream](https://dumps.wikimedia.org/other/clickstream/2026-11/); YAGO 4.5 12,4 ГБ zip — [yago](https://yago-knowledge.org/data/yago4.5/); GeoNames 0,4+0,2 ГБ — [geonames](https://download.geonames.org/export/dump/); Open Library 12,4 ГБ — [openlibrary](https://openlibrary.org/developers/dumps)
- Свой QLever над Wikidata: индекс ~500 ГБ, при сборке до 2× — [docs.qlever.dev](https://docs.qlever.dev/use-cases/) — не помещается в 100–200 ГБ.
- Файлы Wikidata сжаты параллельным bzip2; рекомендован lbzip2 (на Windows — Bzip2), некоторые распаковщики на них ломаются — [Wikidata:Database download](https://www.wikidata.org/wiki/Wikidata:Database_download)
- wd2sql превращает JSON-дамп в индексированный SQLite «на ~90% меньше» исходного — [Database download](https://www.wikidata.org/wiki/Wikidata:Database_download) (от несжатого JSON это всё равно сотни ГБ — оценка, см. ниже)
- Лимиты сетевых путей: WDQS 60 с/запрос, 5 параллельных — [WDQS manual](https://www.mediawiki.org/wiki/Wikidata_Query_Service/User_Manual); Action API 50 сущностей/запрос — [Data access](https://www.wikidata.org/wiki/Wikidata:Data_access); Enterprise free 50 000 запросов/мес, 10/с — [Enterprise docs](https://enterprise.wikimedia.com/docs/)

### Inferences
Оценки (расчётные, не замеренные; исходят из ~4 ядер, lbzip2/zcat в поток, без распаковки на диск):

| Источник | Скачать | Диск после фильтра | RAM | Время обработки | Вердикт |
|---|---|---|---|---|---|
| Cirrus ruwiki_content | 11,5 ГБ | 1–3 ГБ | <1 ГБ | 1–3 ч | да, первым |
| templatelinks + linktarget рувики | 0,6 ГБ | <1 ГБ | 2–4 ГБ (хеш id→имя) | 5–15 мин | да |
| Clickstream рувики, 12 мес | ~1 ГБ | <1 ГБ | <1 ГБ | минуты | да |
| Wikidata через QLever/WDQS/API | 0 | 0,5–1 ГБ | — | 10 мин – 10 ч | да, самый дешёвый путь к типу |
| Wikidata truthy NT | 44–72 ГБ | 1–2 ГБ | <1 ГБ | 2–6 ч (+ скачивание) | да, если не хочется зависеть от сервисов |
| Wikidata полный JSON | 104 ГБ | 2–5 ГБ | <2 ГБ | 8–15 ч (.NET/Rust), 30+ ч (Python) | возможно, но избыточно и съедает диск |
| wb_items_per_site | 1,9 ГБ | <1 ГБ | <1 ГБ | 10–20 мин | не нужно (QID уже есть в page_props рувики) |
| YAGO 4.5 полный | 12,4 ГБ zip | ? | ? | часы | только tiny (200 МБ) ради схемы |
| Свой SPARQL над всем Wikidata | 100+ ГБ | ~500 ГБ | 20+ ГБ | — | нет |
| GeoNames / MusicBrainz / Open Library | 0,6 / ? / 12 ГБ | — | — | минуты–час | по необходимости |

- Скачивание 100 ГБ с dumps.wikimedia.org на домашнем канале — отдельные часы; сервер ограничивает число параллельных соединений ((память), не проверено), поэтому truthy/Cirrus практичнее полного дампа и по этой причине.
- Память нигде не узкое место: все форматы построчные. Узкие места — однопоточная распаковка bzip2 и разбор JSON.
- Для стека автора (.NET + PostgreSQL) естественный конвейер — потоковый фильтр в TSV и `COPY` в PostgreSQL; 1,8 млн узлов с метками/типами и даже 154 млн сырых ссылок PostgreSQL на таком ПК держит без труда.

### Gaps
- Нет свежих опубликованных замеров времени разбора полного дампа на потребительском железе; все времена выше — оценки, их стоит заменить одним замером на первом шарде Cirrus и первых гигабайтах truthy.
- Скорость и ограничения скачивания с dumps.wikimedia.org и состояние зеркал в 2026 — не проверялись.
- Размер YAGO 4.5 после распаковки и требования к его разбору — не найдены.

## 5. Лицензии: CC0 против CC BY-SA для личного локального инструмента и возможной публикации

### Takeaway
Для личного локального инструмента лицензионных препятствий нет ни у одного из открытых источников; различия начинают значить при публикации. CC0-слой (Wikidata, clickstream, просмотры, OpenAlex, ядро MusicBrainz) можно публиковать без условий; CC BY-SA-слой (тексты и вводные абзацы Википедии, YAGO, ConceptNet) требует указания авторства и той же лицензии для производного; BabelNet и БРЭ для публичного продукта непригодны.

### Cited Findings
- Wikidata (основное пространство, свойства, лексемы) — CC0 — [Wikidata:Database download](https://www.wikidata.org/wiki/Wikidata:Database_download)
- Наборы аналитики Викимедиа (clickstream, просмотры) — CC0 — [clickstream readme](https://dumps.wikimedia.org/other/clickstream/readme.html), [pageview_complete readme](https://dumps.wikimedia.org/other/pageview_complete/readme.html)
- Контент Википедии в структурированном наборе Викимедиа — CC BY-SA 4.0 — [HF structured-wikipedia](https://huggingface.co/datasets/wikimedia/structured-wikipedia)
- YAGO 4.5 — CC BY-SA (факты из schema.org — на условиях schema.org) — [yago-knowledge.org](https://yago-knowledge.org/downloads/yago-4-5)
- ConceptNet — CC BY-SA 4.0; зеркало на HF помечает лицензию как «смешанную, по строкам» — [conceptnet.io](https://conceptnet.io), [HF ysginc/conceptnet](https://huggingface.co/datasets/ysginc/conceptnet/blob/main/README.md)
- OpenAlex — CC0 — [OpenAlex OpenAPI](https://help.openalex.org/openapi.json) (по сниппету)
- GeoNames — CC BY 4.0 — [download.geonames.org](https://download.geonames.org/export/dump/)
- MusicBrainz: ядро CC0, производные наборы CC BY-NC-SA 3.0 — [MusicBrainz Download](https://musicbrainz.org/doc/MusicBrainz_Database/Download)
- BabelNet: некоммерческая лицензия, права только для исследовательских организаций — [BabelNet license](https://babelnet.org/full-license)
- БРЭ: «все права защищены», только личное использование без воспроизведения — [bigenc.ru](https://bigenc.ru/p/knowledge-areas) (по сниппету)

### Inferences
(Это рассуждение, не юридическая консультация.)
- Условия CC BY-SA (атрибуция, share-alike) срабатывают при распространении. Локальное приложение для одного человека, доступное по домашней сети, ничего не распространяет — ограничений практически нет. Это же относится к хранению вводных абзацев Википедии в своей базе.
- При публикации: всё, что производно от текста Википедии (описания, взятые из первого предложения; карточки, если в них дословные фрагменты), нужно сопровождать ссылкой на статью и лицензией CC BY-SA. Карточки, написанные ИИ «по мотивам», — серая зона; безопаснее показывать источник.
- Практичный приём с первого дня: хранить у каждого поля происхождение и лицензию (Wikidata/CC0, Википедия/BY-SA, ИИ). Тогда «паспорт» (QID, метка, алиасы, описание Wikidata, тип P31) остаётся целиком в CC0-слое и публикуется без условий, а BY-SA-слой отделим. Это хорошо ложится на уже утверждённую идею статусов и источников у утверждений.
- Структурные таблицы Википедии (кто на кого ссылается, категории, имена шаблонов) — факты о структуре; при публикации осторожнее считать их BY-SA вместе с контентом.
- ConceptNet и YAGO из-за share-alike «заражают» производный граф при публикации; Wikidata и OpenAlex — нет. Это довод держать ядро на CC0-источниках.
- Короткие описания: описания Wikidata — CC0; локальные short description Википедии — часть текста статьи, т.е. BY-SA.

### Gaps
- Официальная формулировка лицензии именно SQL-дампов Википедии (ссылки, категории) не перепроверена ((память): страница условий дампов относит содержимое к CC BY-SA/GFDL).
- Лицензия дампов Open Library не указана на странице дампов.
- Условия использования Рувики-форка и статус прав на материалы БРЭ после ликвидации издателя — по первоисточникам не подтверждены.
- Условия использования Wikimedia Enterprise для бесплатного аккаунта (ограничения на хранение/перераспространение) не читались.
