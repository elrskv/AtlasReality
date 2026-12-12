# Задачи спеки B003 — карточка знания и второй проход проверки

- **Спека:** [`../B003-knowledge-card.ru.md`](../B003-knowledge-card.ru.md), версия 1.0.3
- **План:** [`plan.ru.md`](plan.ru.md), версия 2; [ADR 0011](../../../adr/0011-background-verification-worker.ru.md)
- **Дата:** 11 декабря 2026

> **Исполнителю.** Код продукта в `src/` правится только инструментами Edit и Write — никогда через Bash или PowerShell: хук `spec_gate` должен видеть каждую правку. Тесты идут только на `atlas_test`. Рабочую базу `atlas_probe` не трогать никогда — ни чтением, ни записью.

Одна задача — один проверяемый шаг. Задача закрыта, когда прошла её проверка. Отметки ставятся по ходу работы, тем же коммитом, что и код. Внутри задачи тест пишется первым (стандарт сервиса, §12). Пути — от `src/`; «Ф» — фаза плана, «К» — критерий приёмки спеки, «находка N» — таблица тестов по находкам GPT в плане.

**Миграций нет** (план, «Данные»): схема `atlas` не меняется, поэтому задачи копии слоя автора нет. Это сторожит `MigrationsTests` («различий нет») в T14 и T59.

## Подготовка — проверки до кода, чистый код, чтение (Ф0–Ф2; К 1, 3, 5, 13 — чтение)

### Ф0. Проверки до кода

- [ ] T01 — Читающий контекст на соединении и транзакции пишущего (`UseNpgsql(connection)`, `UseTransactionAsync`) видит незафиксированные строки `atlas` и черновик · файлы: `Atlas.Tests/Infrastructure/WrittenReadSpikeTests.cs` · проверка: тест на `atlas_test` зелёный; не вышло — запасной ход решения 4 плана, запись в «Что всплыло», вопрос координатору до T26
- [x] T02 — Только чтение `atlas_test` через `psql`: `prompt_version` обращений десяти описаний пробы; сколько знаний без описания имеют действующие связи (риски 2 и 11) · проверка: числа в «Что всплыло»; версия начинается с `product-` — стоп, план правится до T43. **Решение по T02 — условие начала T15 и T42:** признак «карточка написана сервисом» один, общий для чтения (`check = none`) и `RescanCards`; если версии пробы начинаются с `product-`, признак — точный список версий сервиса (GPT, задачи)
- [x] T03 — `EXPLAIN ANALYZE` на `atlas_test`: медиана (50 последних `card` по убыванию `id`) и счёт попыток `verify` за сутки (риск 10) · проверка: время в «Что всплыло», миллисекунды
- [ ] T04 — Проба формы описания на выброс (рабочее дерево не коммитится): запись с `int? To` в ответе `POST`, ответ 200 без тела; собрать `openapi/v1.json` · проверка: у `GetKnowledge`/`FlyTo` `to` — `integer` без `null`, у пробной схемы — с `null`; `DocumentationTests` принимает 200 без тела; итог — в «Что всплыло»; понимает ли это генератор типов неба — вопрос сессии неба через PO. Генератор неба (openapi-typescript 7.13) раздельные схемы принимает — подтверждено сессией неба 11.12

### Ф1. Чистый код

- [ ] T05 — `CardText.Read` (слова без скобок + отрезки упоминаний в UTF-16) и `IsBalanced`; `ForDisplay` через `Read` · файлы: `Atlas.Application/Features/Stars/CardText.cs` · проверка: `CardTextTests` — позиции, знак вне основной плоскости перед упоминанием, незакрытые и вложенные скобки (К 13)
- [ ] T06 — `CardPrompt`, `CardAnswer`, `CardAnswerLink`, `CardAnswerParser` · файлы: `Atlas.Application/Features/Cards/Ai/` · проверка: `CardAnswerParserTests` — пустое описание, скобки, отбрасывание связей, `status` → `null`, `source` не `list` → `own`, пределы длины, `answer.Json` — объект от `{` до `}`
- [ ] T07 — `MoreAnswerParser`, `MoreParagraph.Fit` · файлы: `Features/Cards/Ai/MoreAnswerParser.cs`, `Features/Cards/MoreParagraph.cs` · проверка: `MoreAnswerParserTests`, `MoreParagraphTests` — обрезка по предложению, `IsBalanced`, не поместилось первое
- [ ] T08 — `VerifyAnswer`, `VerifyLinkChange`, `VerifyAnswerParser`, `VerifyFixes`, `BadVerifyAnswerException` · файлы: `Features/Cards/Ai/` · проверка: `VerifyAnswerParserTests` (находка 1: `{}`, без любого из трёх массивов, массив вместо объекта, чужой JSON; чужой и повторный номер связи), `VerifyFixesTests` (не найден, дважды, пересечение, пустой итог, скобки, охват «дописанное») (К 8)
- [ ] T09 — `LinkKindLabel`, `LinkKindLockKeys` (вид 5), `VerifyScope` · файлы: `Features/Cards/` · проверка: `LinkKindLabelTests` (ключ не зависит от регистра), `VerifyScopeTests`
- [ ] T10 — `CardCheck`, `Mention`, `ICardMarks` + `CardMarksSnapshot`, `CardCheckRule.Of` · файлы: `Features/Stars/` · проверка: `CardCheckRuleTests` — пять строк таблицы плана по порядку
- [ ] T11 — Контракт ответа записи: `WrittenKnowledgeView`, `WrittenCardView`, `WrittenWay`, `WrittenMention`, `WrittenKnowledge.From` · файлы: `Features/Cards/Written/` · проверка: `WrittenKnowledgeTests` — номера из `rolledBack` → `null`, `CardWriting = false`, `Dry`
- [ ] T12 — `CardBoard`, часть «замок»: `ICardLock`, `CardHold`, режимы `Writing`/`DryWriting`/`Applying`, счётчик изменений · файлы: `Features/Cards/Board/` · проверка: `CardBoardTests` — 409 сразу при записи, ожидание за `Applying`, пробная запись не меняет `version` и `cardWriting`
- [ ] T13 — `CardBoard`, часть «состояния»: `ICheckBoard` (`Reserve`, `Withdraw`, `Confirm`, `Request`, `Attempted`, `Settle`, `Refill`), `QueuedCard`, `RequestOutcome`, открытые `IVerificationConsumer` и `VerificationTicket`, реализация `ICardMarks` · проверка: `CardBoardTests` — очередь по знанию, места, `Settle` не создаёт запись, устаревшая версия не трогает новую, `Return` в голову, `Refill` не трогает очередь и взятое. `VerificationTicket` и команда `VerifyCard` несут номер версии описания, за которую взято место (не только знание) — GPT, задачи

### Ф2. Чтение

- [ ] T14 — `Generation.StartedAt` с открытым `set`; `IAtlasDb` + `Descriptions`, `LinkKinds`, `LinkFamilies`, `Claims`; `AtlasReadDbContext.Generations` · проверка: сборка, `ModelTests`, `MigrationsTests` — «различий нет» (схема не тронута)
- [ ] T15 — Новые поля `KnowledgeView`, `CardView`, `Way`; `ICardReader`, `CardReader`, `CardSnapshot` (описание, `extended`, `corrections`, `mentions`, новейшее утверждение связи) · файлы: `Features/Stars/*`, `Atlas.Infrastructure/Readers/` · проверка: `KnowledgeTests` — карточка пробы: `check = none`, `extended = false`, `corrections` пуст, `mentions` по строкам сверки; у пути по правилу `claim`/`status` пусты (К 3, 13)
- [ ] T16 — Согласованное чтение в `KnowledgeReader` (`RepeatableRead`, отметки до и после, до трёх попыток) и медиана запросом в снимке; регистрация `CardBoard` одиночкой в `ApplicationSetup` · проверка: `KnowledgeReaderTests` — заслонка между снимком и вторым чтением отметок, чтение повторено; `CardPaceTests` — меньше пяти строк → 8 (К 3, 5)
- [ ] T17 — Коды ошибок: `ProblemCode` + 4, четыре исключения, `MessageKey`, `ProblemTable`, `Messages.resx`, `MessageKeys.cs`, случаи `ai-bad-answer.detail.*` карточки · проверка: `ProblemBodyTests`, `MessageResourcesTests`, `ErrorCodesTests` (К 10)

## UC-1 — автор просит карточку (Ф3; К 2, 3, 4, 5, 6, 10, 13)

Сценарий идёт до конца, прежде чем начинается UC-2. Порядок: общие службы → срез → тесты.

- [ ] T18 — Инфраструктура тестов: `GateHooks.Answer` (ответ по назначению, сценарию, `ReplayLinkIds`), счётчики обращений по назначению, `ScriptedAi` зовёт его первым; `CardFactory : GatedFactory` (`ManualTimeProvider`, `DailyCap` параметром) · файлы: `Atlas.Tests/Infrastructure/Gates/` · проверка: весь прежний набор тестов зелёный
- [ ] T19 — `INameSettling`/`NameSettling` вынесены из `QuestionAnswering`; поведение вопросов прежнее · проверка: `NewNameRaceTests`, `QuestionTests`, `SubmissionTests` зелёные без правок
- [ ] T20 — Начальные соседи сверки: `INameReconciler.ResolveAsync(names, neighbours, ct)`, `NameReconciler` строка 23 · проверка: `NameReconcilerTests` — сосед-звезда выбирает знание; прежняя перегрузка ведёт себя как раньше
- [ ] T21 — `ICardSourceReader`, `CardSourceReader`, `CardSource`, `Candidate`: `draft.first_ways(id, 100)` с названиями, семейства, `taken`, `ArticleLinksAsync` · проверка: `CardSourceReaderTests` на `atlas_test` — знание со статьёй и вне реестра
- [ ] T22 — `AiRequest.ReplayVariant`, `ReplayLinkIds`; `ReplayGateway`, `Recorded`, `RecordedAnswer`: `version`, `answers`, порядок выбора, предел 180 с через `TimeProvider`, имя файла в журнал · проверка: `ReplayGatewayTests` — `version: more` не отвечает карточке и наоборот, смена строки версии запроса выбор не меняет (находка 10), `answers` по порядку и последний повторяется, 180 с → `AiTimeoutException`, отмена вызывающего → `OperationCanceledException`
- [ ] T23 — `CardRows`, `ICardRows`: строки связи, утверждения, сверки, вид связи под замком вида 5 (дописать вид в `IWriteTransaction`), происхождение `article`/`both`/`ai` · проверка: `CardRowsTests` на `atlas_test` в откатанной транзакции — вид в другом регистре берётся прежний, происхождение по `draft.candidate`
- [ ] T24 — `ICardTurn`, `CardTurn`, `CardDeadline`: срок 190 с до первого чтения, слияние, замок, тело, снятие в `finally` · проверка: `CardTurnTests` — неизвестный номер → `NotFoundException`; часы за 190 с на первом чтении → `AiTimeoutException`; замок снят после исключения
- [ ] T25 — `ICommitOutcome`, `CommitOutcome`: чтение основной базы в своей области, повтор раз в секунду, пока база не ответит · проверка: `CommitOutcomeTests` — версия есть/нет; отказ не из-за связи → исключение
- [ ] T26 — `IWrittenKnowledgeReader`, `WrittenKnowledgeReader` (ядро `KnowledgeReader` на пишущей транзакции, `exceptGeneration`), регистрация в `DataSetup` · проверка: тест T01 переведён на читателя — незафиксированная карточка видна; исключённое обращение не входит в медиану
- [ ] T27 — `VerificationOptions` + валидатор, `appsettings.json` (`DailyCap: 20`), привязка в `Platform/Setup.cs`; `IVerificationBudget`, `VerificationBudget` (`ReserveAsync`, `RequestAsync`, `AttemptAsync`, `RefillAsync` под затвором) · проверка: `VerificationBudgetTests` — сутки по местному времени, в счёт только `verify` с `product-verify-%`; `DailyCap < 0` — отказ при старте
- [ ] T28 — Срез `WriteCard`: `Command`, `Handler` (шаги 1–14 плана), адрес `Atlas.Api/Features/Cards/WriteCard/Endpoint.cs` (`bool? dry`, маркер `ApplicationStopping`), регистрации в `ApplicationSetup` · проверка: `CardTests.Writes_card` — 200, карточка, `check = pending`
- [ ] T29 — Записанные ответы карточки в `Atlas.Tests/replay/`: `card-any`, `card-slow`, `card-slow-2`, `card-wait`, `card-timeout`, `card-broken`, `card-retry`, `card-invented` (ключи — звёзды `atlas_test` со статьёй и без карточки) · проверка: `ReplayGatewayTests.Every_replay_file_parses`
- [ ] T30 — `CardTests` полностью: `GET` равен ответу `POST` (с точностью до типа `to`), `cardWritingP50Seconds = 8` до нажатия, в базе одно `card`, действующее описание, связи с утверждениями, строки сверки сохранённых связей и упоминаний, у связи сверх шести строки нет; `mentions`: подстрока — слово, `to` — знание (К 3, 13). Повтор `POST` — та же карточка, обращений и строк `generation` не прибавилось (К 4)
- [ ] T31 — `CardDryTests` на `ForceDryFactory` и с `dry=true`: 200, слова без скобок, один абзац, `ai_created`, 1–6 путей с семейством, видом, утверждением, статусом, `ways` = связи карточки, `dry = true`, `check = none`, строк `atlas` не прибавилось; тест равенства пишущего и пробного ответа; `GET` и перелёт после пробного прогона без `to: null` (К 2, находка 9)
- [ ] T32 — `CardRaceTests`: B остановлен перед замком, A пишет и выходит — B получает 200, обращение `card` одно (К 2, прочтение плана, отступление 2); ИИ остановлен — второй `POST` 409 `card-in-progress`, `GET` — `cardWriting = true`, после — `false` (К 5)
- [ ] T33 — `CardNewNameTests`: выдуманное название → путь с номером, `GET` по нему 200, `origin = ai`; две карточки с одним новым названием — одно знание (К 6); `LinkKindRaceTests` — одна формулировка в разном регистре — один вид
- [ ] T34 — `CardErrorTests`: 404 `not-found`; часы за 190 с в `AiBefore` → 504 `ai-timeout`; ответ без годной связи → 502 `ai-bad-answer`; строк не прибавилось, `type` и русский `detail` (К 10). `CardDeadlineTests` (находка 11): срок идёт до первого чтения; `card-timeout` (185 с) → 504 на 180-й секунде
- [ ] T35 — `CardCommitTests` (находка 6, карточка): `LoseConfirmation` → 200, `check = pending`; `FailBeforeCommit` → 500, ни состояния, ни места, повтор зовёт ИИ; срок после `SaveChanges` до `COMMIT` → 504, состояния нет; сбой читателя ответа → состояния нет
- [ ] T36 — `CardLeftoverLinksTests` (находка 7): прежняя связь к X не тронута, новых к X нет, записано шесть; годны только связи к связанным целям → 502, в базе ничего **Правило изменено (GPT, задачи):** прежние действующие связи звезды без действующего описания (следы пробы) снимаются (`retired_at`) в той же транзакции записи карточки, до отбора — строки остаются, цели свободны; проверка: `card.links` и `ways` в ответах `POST` и `GET` — ровно связи новой карточки, не больше шести, старая связь к X — снята, новая к X допустима
- [ ] T37 — `CardPaceTests` (находка 2): после пяти записей — медиана до десятых; пробный прогон и откатанная запись значения не меняют; типа `ICardPace` в коде нет
- [ ] T38 — `VerificationBudgetRaceTests`, часть «две карточки» (находка 3): `DailyCap = 1`, две записи на `BeforeReserve` отпущены вместе — одна `pending`, одна `deferred`; заслонка `AfterAttempt` — место в этот миг не выдаётся. Только гонка двух `ReserveAsync`; передача места из памяти в базу — T43a

## UC-2 — обрыв связи или перезагрузка неба (К 11, 5)

- [ ] T39 — `CardDropTests`: клиент отменяет `POST`, пока ИИ остановлен, — `GET` даёт `cardWriting = true`; заслонка отпущена — `GET` отдаёт карточку (образец — обрыв вопроса в `SubmissionTests`); пробный `POST` `cardWriting` не ставит; ИИ упал — карточки нет, `cardWriting = false` (К 11, 5)

## UC-3 — сервис проверяет карточку (Ф4; К 7, 8, 9)

- [ ] T40 — Подстановка `"$N"` в `ReplayGateway` из `ReplayLinkIds` · проверка: `ReplayGatewayTests` — `$1` — первая по компасу; `$N` вне списка остаётся как есть
- [ ] T41 — Срез `VerifyCard`: `VerifyPrompt`, `Command`, `Handler` (шаги 1–11, правило выхода), перенос и сверка упоминаний, `CommitOutcome.DescriptionOfGenerationExistsAsync` · проверка: `VerifyTests.Fixes_card` через область служб — правка, `drop`, `corrections`, упоминания прежних слов к прежним знаниям, `verify`, новая действующая версия, прежняя недействующая
- [ ] T42 — Срез `RescanCards` (`Command`, `Handler`, `RefillAsync`) · проверка: `RescanTests` — карточки сервиса в очереди новыми первыми; карточка пробы `none`, обращений нет; знание без карточки не берётся; на `ForceDryFactory` после `RescanCards` обращений `verify` нет (К 9)
- [ ] T43 — `VerificationWorker`, `BackgroundSetup`, `AddAtlasBackground(serves)` в `Platform/Setup.cs`: не в `migrate`, не при сборке описания, выход при `ForceDry`; `catch` цикла в журнал · проверка: `HostTests`, `StartupReportTests`, `DocumentationTests` зелёные; весь набор зелёный (риск 9)
- [ ] T43a — `VerificationBudgetRaceTests`, часть «передача места» (после T41–T43): заслонка на фиксации строки попытки — конкурент места не получает; фон делает ровно одно обращение `verify` (GPT, задачи)
- [ ] T44 — Записанные ответы проверки: `verify-any`, `card-checked` + `verify-fixes`, `verify-slow`, `verify-broken`, `verify-queue-1`/`-2`, `verify-drop-all` · проверка: `ReplayGatewayTests.Every_replay_file_parses`
- [ ] T45 — `VerifyTests` через фон: К 7 сценарно; новая фабрика на той же копии — `corrections` те же; пустой ответ → `ai_verified`, текст и связи прежние; сняты все связи — путей нет (асинхронный раздел, пункт 6)
- [ ] T46 — `VerifyFailureTests` (К 8): ответ не по форме, `{}`, `find` не найден, дважды, пересечение, пустой итог, чужой номер связи → `ai_created`, `failed`, от проверки только строка попытки без ответа (находка 1)
- [ ] T47 — `VerifyExitTests` (находка 5), `CardCommitTests` для записи проверки (находка 6: `LoseConfirmation` → `done`, `FailBeforeCommit` → `failed`), `CardDeadlineTests` проверки (находка 11: 180 с → `failed`; остановка фабрики посреди обращения — `failed` нет, строка есть, после запуска в очереди); плюс: действующего описания уже нет или оно уже проверено к началу обработки, сбой первого чтения — место старой версии освобождено, состояние новой версии не тронуто (GPT, задачи)
- [ ] T48 — `VerificationCapTests` (К 9): пять карточек при `DailyCap = 0`; фабрика с `DailyCap = 2` — ровно два `verify` (одно неудачное), три `deferred`; новая фабрика в те же сутки — ноль; остановка посреди обращения — счёт сохранён; `Clock.Advance` за полночь — оставшиеся в очереди. `DayChangeTests` (находка 4), часть карточек сервиса и билета на границе
- [ ] T49 — `ArchitectureTests` (находка 8): `Atlas.Api` не называет `ICheckBoard`, `ICardLock`, `CardBoard`; у `Atlas.Application` `InternalsVisibleTo` — только `Atlas.Tests`

## UC-4 — повторить проверку (К 8, 9, 14)

- [ ] T50 — Срез `RequestVerification`: `Command`, `Handler` (порядок проверок плана), адрес `.../card/verification` (202 и 200 без тела, `bool? dry`) · проверка: `RequestVerificationTests` — 202; повтор во время проверки 202 и одно обращение; проверенная 200; `ForceDryFactory` и `dry=true` → 409 `verification-off`; без карточки 404 `card-missing`; неизвестный 404 `not-found`; предел → 409 `verification-cap`; карточка пробы (SQL теста, версия не `product-…`) по просьбе проверена (К 8, 9)
- [ ] T50a — `RequestVerificationTests.Failed_then_retried` (К 8, сквозной): место в пределе есть; первая попытка `failed`; ручной запрос 202; ровно одно новое обращение `verify`; карточка доходит до `done` (GPT, задачи)
- [ ] T51 — `VerificationBudgetRaceTests`, часть «карточка против просьбы» (находка 3); `DayChangeTests`: принятая просьба о карточке пробы переживает смену дня и не становится `none` (находка 4)

## UC-5 — автор просит «ещё» (Ф5; К 12, 8)

- [ ] T52 — Срез `WriteMore`: `MorePrompt`, `Command`, `Handler` (шаги 1–9, перенос упоминаний), адрес `.../card/more` · проверка: `MoreTests.Extends_card` — шесть связей + «ещё»: два абзаца, новых путей ≤ 2, всего ≤ 8, `extended = true`, `pending`
- [ ] T53 — Записанные ответы `card-more-any`, `card-more-long`, `card-more-slow`, `card-more-broken`; `MoreTests` полностью: второе «ещё» без ИИ; длинный абзац обрезан; два одновременных — одно обращение и 409, повтор 200 без ИИ; обрыв — `cardWriting = true`, затем `extended = true`; без карточки 404 `card-missing`; не по форме → 502; прежние упоминания к прежним знаниям; пробный прогон (К 12)
- [ ] T54 — `VerifyScopeScenarioTests`: проверка после «ещё» на проверенной карточке несёт `CHECK THIS` с новым абзацем и новой связью, `$1` — по компасу (К 12, находка 10); «неудача → „ещё“ → удача» — без `CHECK THIS`, `ai_verified` только после неё; «ещё» во время проверки — результат отброшен, новая версия проверена следом, устаревшая неудача её состояние не меняет (К 8, находка 5). Вход для `$1`: старая связь — первая по компасу, новая в тексте запроса стоит раньше неё (в `CHECK THIS`); проверка — по итоговому изменению: `"$1"` применился к старой связи (GPT, задачи)

## Завершение (К 1, 14)

- [ ] T55 — `Atlas.Api.http`: «написать карточку», «ещё», «повторить проверку»; XML-описания адресов и ответов с примерами, 403 у трёх `POST`; `openapi/v1.json` пересобран · проверка: `ContractTests` (тринадцать адресов, `.http` спрашивает каждый; `to` — `integer` без `null` в `GetKnowledge`, `FlyTo`, `GoBack`, `GetTrail`, с `null` — в `WriteCard`, `WriteMore`), `DocumentationTests` (К 14). Плюс проверка описания OpenAPI по договорённости с F002 (план, «Схемы OpenAPI для неба»): `WrittenKnowledgeView`/`WrittenWay` отдельно от `KnowledgeView`/`Way`, без наследования; `required` содержит `dry`, `cardWriting`, `cardWritingP50Seconds`, `check`, `extended`, `corrections`, `mentions`; `check` — перечисление из пяти значений
- [ ] T56 — `src/Atlas.Tests/replay/README.md`: таблица «файл — звезда — ветка» для F002 и тестировщика · проверка: каждый файл каталога в таблице
- [ ] T57 — Документы: стандарт сервиса §4 (фоновая точка входа), §8 (строка попытки проверки до ИИ), §9 (`CardBoard` — не кеш); строка ADR 0011 в `docs/adr/README.ru.md`; долг в `docs/tech-debt.ru.md` (к TD-29 — `CardBoard` и затвор предела; `corrections`/`model`/регистр вида — к следующей правке схемы; TD-14 растёт); английские версии, где они есть, тем же коммитом · проверка: `git diff` прочитан; слепая проверка GPT после коммита
- [ ] T58 — Пишущие сценарии на экземпляре, который писать не может: `.http` на `product-test` (5091) — карточка и «ещё» отвечают с `dry = true`, «повторить проверку» — 409, строк в `atlas_test` не прибавилось (К 2)
- [ ] T59 — `dotnet build src/Atlas.slnx` без предупреждений, `dotnet test` — все зелёные, вывод называет `atlas_test`, `MigrationsTests` — «различий нет» (К 1)
- [ ] T60 — Агент `spec-reviewer` запущен; его доклад приложен к отчёту в сессию «Управление разработкой»
- [ ] T60a — Профиль запуска с настоящим ИИ и записью в выделенную копию (`atlas_try`) для К 7 и замера рисков 3–4: новая строка `.claude/launch.json` (имя и порт — свободные); запускать — только после согласия автора через PO (тратит подписку: около десяти карточек и их проверок) (GPT, задачи)
- [ ] T60b — Профиль `product-test-write-cap0` в `.claude/launch.json`: как `product-test-write`, плюс `--Atlas:Verification:DailyCap 0` (критерий 4e F002: предел 0, затем перезапуск с 20 на обычном профиле) · проверка: на нём карточка пишется, `check = deferred`, обращений `verify` нет (просьба сессии неба)
- [ ] T61 — Передача тестировщику (сессия AtlasReality-QA, SendMessage): номера задач, отправленный хеш, критерии 1–14, своя сборка и порты; руками — К 3 на 5093 (`atlas_try`, `verify-slow`), К 7 с настоящим ИИ на `atlas_try`, замер рисков 3–4 (десять карточек: время, доля `failed`)
- [ ] T62 — После тестировщика без открытых `blocker`/`major`: статус спеки «реализована», реестр обновлён (приёмка — слово автора, `/spec-accept`). Условие закрытия: результаты К 7 и замера получены; больше трёх `failed` из десяти — правка запроса проверки и повторный прогон (риск 3 плана)

## Сверка документов: что не сходится

Спека и план не правились; пункты 1–2 — редакционные, для автора через PO.

1. **Медиана.** Спека, «Опрос из неба»: `cardWritingP50Seconds` «считается раз после каждой записи и хранится в памяти». План 2 (находка 2) и ADR 0011, пункт 2: считается запросом на каждый `GET`, в памяти не хранится. Клиент разницы не видит; нужна редакция спеки (1.0.4).
2. **«В базе ничего» при неудаче проверки.** Асинхронный раздел, пункт 5, и UC-3 говорят «в базе ничего»; пункт 1 того же раздела, «Изменения в B001» и критерий 8 — «только строка попытки без ответа». План и задачи следуют пункту 1 и критерию 8; пункт 5 и UC-3 стоит поправить редакцией.
3. **К 2, «запрос, ждавший замка».** По уточнению 2 второй запрос во время записи получает 409, а не ждёт. План (отступление 2) проверяет смысл — проверку карточки под замком (T32). Не пробел, но прочтение, а не буква критерия.
4. **Ф0(б), генератор типов неба** — сторона фронтенда: бэкенд проверяет только форму `openapi/v1.json` (T04, T55), вопрос сессии неба — через PO.
5. **Ф0(в) может поменять правило «написана сервисом»** (риск 2): если версии пробы начинаются с `product-`, план правится до T42 — это изменение плана, не спеки.
6. **Схема.** Ничто в плане не требует миграции: `Generation.StartedAt` — только открытый `set` в домене; индекс по `lower(label)` (риск 7), столбец `corrections`, `model` попытки и уникальность вида без регистра — долг к будущей правке схемы, задач на них нет.
7. **ADR 0011** — «предложено», строки в реестре ADR нет и английской версии нет: строка — T57; английская версия ADR в задачи не входит.

## Что всплыло по ходу

Находки, которых нет ни в спеке, ни в плане: что найдено и что с этим сделано.

- **T02 (13.12, `atlas_test`, только чтение).** Десять описаний пробы — обращения `card` с `prompt_version` «проба 007, смешанный способ»; кроме них в `generation` только `route` («проба 009, по памяти» ×6, `service-0.1` ×1). Ни одна версия не начинается с `product-` — правило «написана сервисом = версия `product-%`» остаётся, план не правится; T15 и T42 открыты. Знаний без действующего описания с действующими связями — 0 (все 76 действующих связей у звёзд с карточкой): снятие следов пробы при записи (T36) на `atlas_test` проверяется только на подготовленных в тесте строках. На `atlas_probe` число не мерилось (рабочая база не читается).
- **T03 (13.12, `atlas_test`, `EXPLAIN ANALYZE`).** Медиана 50 последних `card` (`product-%`, по убыванию `id`) — 0,11 мс; счёт `verify` за сутки — 0,05 мс; в `generation` 17 строк, план — последовательный проход. Индекс не нужен; при росте журнала до тысяч строк — пересмотреть (риск 10).

