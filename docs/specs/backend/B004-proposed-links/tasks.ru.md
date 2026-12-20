# Задачи спеки B004 — связи по кнопке, когда у звезды их нет

- **Спека:** [`../B004-proposed-links.ru.md`](../B004-proposed-links.ru.md), версия 1.0.1
- **План:** [`plan.ru.md`](plan.ru.md), версия 2
- **Дата:** 20 декабря 2026

> **Исполнителю.** Код продукта в `src/` правится только инструментами Edit и Write — никогда через Bash или PowerShell: хук `spec_gate` должен видеть каждую правку. Тесты идут только на `atlas_test`. Рабочую базу `atlas_probe` не трогать никогда — ни чтением, ни записью. Сервер `product` (5090) не трогать. Два пакета тесты одновременно не гоняют. Методы — не длиннее 30 строк (`MethodLengthTests`, исключений не прибавлять).

Одна задача — один проверяемый шаг. Задача закрыта, когда прошла её проверка. Отметки ставятся по ходу работы, тем же коммитом, что и код. Внутри задачи тест пишется первым (стандарт сервиса, §12). Пути — от `src/`; «П» — пакет плана («Порядок работ»), «К» — критерий приёмки спеки, «находка N» — таблица «Тесты по находкам слепой проверки» плана. Позиционные конструкторы записей и подставные реализации интерфейсов в тестах правит тот пакет, который меняет запись или интерфейс: после каждого пакета сборка тестов собирается и весь набор зелёный.

## Подготовка — П0 (сделан 20 декабря, итоги в плане)

- [x] T01 — Проверки до кода на `atlas_test` (только чтение): названия R–R5, S, T2, T3, T4 свободны; «Свет» — 5376, `wikipedia`; сверка находит знание только через строку имени; следов пробы ноль; знаний `author` ноль; звезды «ссылки есть, правило пусто» нет · проверка: итоги в плане, раздел «Порядок работ», П0

## П1 — данные и долг миграций (К 1, 10)

Порядок: перечисление → миграция → тесты. Пишется одновременно с П2.

- [ ] T02 — `GenerationPurpose.Links` последним · файлы: `Atlas.Domain/Codes/GenerationPurpose.cs` · проверка: `ModelTests` — текст ограничения `'card', 'verify', 'route', 'links'`
- [ ] T03 — Миграция `LinksPurpose` через `dotnet run src/tools/add-migration.cs -- LinksPurpose`: `Up` — две команды плана («Данные»), `Down` — `NotSupportedException` первым и единственным оператором · файлы: `Atlas.Infrastructure/Persistence/Migrations/*_LinksPurpose*.cs`, снимок модели · проверка: `migrate --database atlas_test`; `MigrationsTests` — «различий нет»; вставка обращения `links` проходит, `nonsense` — нет
- [ ] T04 — TD-58: `Down` у `Baseline`, `FictionalKind`, `UniqueVisit` — один `throw new NotSupportedException(...)`; `Up` не тронут · файлы: три миграции, `Atlas.Tests/Data/MigrationDownTests.cs` · проверка: `MigrationDownTests` — у каждого наследника `Migration` сборки `Down` бросает и не оставляет операций; `migrate --compare --database atlas_test` — «No differences.»
- [ ] T05 — TD-59: `MigrateCommand.LockTimeout` — `internal const`; `TestDatabase.WithLockTimeout` берёт её · файлы: `Persistence/Migrating/MigrateCommand.cs`, `Atlas.Tests/Infrastructure/TestDatabase.cs` · проверка: `DatabaseTests` (`show lock_timeout`) зелёный

## П2 — замок и ошибка (К 4, 10)

Пишется одновременно с П1; тесты — не одновременно.

- [ ] T06 — `LinksInProgressException`, `ProblemCode.LinksInProgress`, `MessageKey`, строка `ProblemTable`, `links-in-progress.title`/`.detail` в `Messages.resx` и `MessageKeys.cs` · файлы: `Atlas.Application/Common/Errors/`, `Atlas.Api/Platform/Errors/ProblemTable.cs`, `Atlas.Api/Platform/Localization/` · проверка: `CardProblemCodesTests`, `MessageResourcesTests`, `ProblemBodyTests` — 409, `type = links-in-progress`, русские `title` и `detail`
- [ ] T07 — `CardMode.Proposing`, `ICardLock.EnterProposingAsync`, правила `CardBoard.EnterAsync` по держателю (таблица плана «Замок»), счётчик изменений на входе и выходе; `CardMarksSnapshot.Proposing`, `Quiet` — `false`, позиционные конструкторы (`CardBoard.cs:150`, в тестах — `KnowledgeReaderTests.cs:215` и др.); `Read` отдаёт `Proposing` · файлы: `Features/Cards/Board/`, `Features/Stars/ICardMarks.cs`, тесты · проверка: `CardBoardProposingTests` — таблица отказов (`Writing`/`DryWriting` держит → `CardInProgressException`; `Proposing` держит → `LinksInProgressException`), счётчик растёт на входе и выходе, `Applying` ждёт за `Proposing`, `Proposing` ждёт за `Applying`
- [ ] T08 — Чистый `CardMarksSnapshot.Settled(before)` · файлы: `Features/Stars/ICardMarks.cs`, тесты · проверка: `CardMarksSettledTests` — четыре перехода находки 5: `Proposing` → `Writing`, `Writing` → `Proposing`, занято → свободно, свободно → занято; истинных не больше одного
- [ ] T09 — `ICardTurn.RunLinksAsync<T>` — то же ядро, вход `EnterProposingAsync`; `CardLockSpy` проводит новый вход через `BeforeCardLock` · файлы: `Features/Cards/ICardTurn.cs`, `CardTurn.cs`, `Atlas.Tests/Infrastructure/Gates/CardLockSpy.cs` · проверка: `CardTurnTests` (дополнение) — неизвестный номер → 404, срок → 504, замок снят после исключения

## П3 — чтение и контракт (К 2, 4, 7, 10)

После П1 и П2.

- [ ] T10 — `Way.Confirmed`, `KnowledgeView.LinksWriting`, `WrittenWay.Confirmed`, `WrittenKnowledgeView.LinksWriting` (в ответе записи `false`), `WrittenKnowledge.From`, `<example>`; конструкторы в тестах · файлы: `Features/Stars/`, `Features/Cards/Written*` · проверка: сборка; `WrittenKnowledgeTests` — `LinksWriting = false`
- [ ] T11 — `CardReader.DetailsAsync` читает `k.Origin` → `Confirmed = origin != ai`; `ICardReader.ProposedAsync` — действующие связи с обращением `links` (общий частный метод с `ReadLinksAsync`) · файлы: `Atlas.Infrastructure/Readers/ICardReader.cs`, `CardReader.cs` · проверка: `ConfirmedTests` — `wikipedia`, `author` → `true`, `ai` → `false`; поле есть у путей по правилу и у связей карточки
- [ ] T12 — `KnowledgeReader`: ветка «карточка → её связи; иначе предложенные; пусто → правило»; `Assemble` ставит `LinksWriting`; третья попытка — `after.Settled(before)` · файлы: `Atlas.Infrastructure/Readers/KnowledgeReader.cs` · проверка: `ProposedWaysReadTests` (связи заводит SQL): предложенные связи — пути; след пробы (обращение не `links`) — не путь, отдаются пути по правилу (К 7); `KnowledgeReaderTests` — отметка `Proposing` → `linksWriting`, третья попытка в оба перехода (находка 5)
- [ ] T13 — `openapi/v1.json` заново; `confirmed` (`Way`, `WrittenWay`), `linksWriting` (`KnowledgeView`, `WrittenKnowledgeView`) обязательные; `ContractTests` и `DocumentationTests` дополнены проверкой всех четырёх полей · файлы: `Atlas.Api/openapi/v1.json`, `Atlas.Tests/**/ContractTests.cs`, `DocumentationTests.cs` · проверка: `ContractTests`, `DocumentationTests` зелёные; весь набор зелёный

## П4 — предложить связи (UC-1; К 1–8)

После П3. Порядок: чистые части → строки → обработчик → адрес → сценарные тесты.

- [ ] T14 — `LinksPrompt` (`product-links-1`, текст плана «ИИ»), `LinksAnswer`, `LinksAnswerParser` (через `AnswerReader.Links`, каждой связи `FromList = false`) · файлы: `Features/Cards/Ai/Links*.cs` · проверка: `LinksPromptTests` — название, начало статьи, семейства, нет кандидатов; `LinksAnswerParserTests` — неизвестное семейство, пустые вид и утверждение отброшены, недопустимый статус → пусто, непрошеный `source: "list"` → `FromList` ложно (К 5, 6, находка 1)
- [ ] T15 — `LinkChoice.Take(star, families, links, targets, max, onDrop)` вынесен из `WriteCard.Choose`; `WriteCard` зовёт его с 6 · файлы: `Features/Cards/LinkChoice.cs`, `WriteCard/Command.cs` · проверка: `LinkChoiceTests` — сама звезда, повтор цели (новые — по нормальной форме), шесть → пять, пусто → `AiBadAnswerException`; прежние тесты карточки зелёные без правок смысла
- [ ] T16 — `ICardRows.RetireLiveLinksAsync` (вынесено из `WriteCard.RetireTracesAsync`, свой `SaveChangesAsync`) и `AttachLinksAsync` → `AttachedLinks`; `AttachLink` берёт номер звезды параметром · файлы: `Features/Cards/ICardRows.cs`, `CardRows.cs`, `WriteCard/Command.cs` · проверка: `LinksOriginTests` (подставной `ICardSourceReader`) — цель среди ссылок статьи → `both`, иначе `ai`, `source: "list"` → `both`, не `article` (К 6, находка 1); `CardRowsTests` зелёные
- [ ] T17 — `ICommitOutcome.GenerationWrittenAsync(generationId, transactionId, stopping)` — исход по статусу транзакции (план, шаг 11); `OutcomeSpy` реализует его через `BeforeAsync` · файлы: `Features/Cards/ICommitOutcome.cs`, `CommitOutcome.cs`, `Atlas.Tests/Infrastructure/Gates/OutcomeSpy.cs` · проверка: `CommitOutcomeTests` — строка видна → записано; `in progress` → ждать; `aborted`/неизвестный/пустой номер → нет; `committed` без строки — три чтения, затем нет
- [ ] T18 — `LinksFinish`: ответ читателем в транзакции, `tx.CommitAsync(ct)` под сроком, потерянное подтверждение → `GenerationWrittenAsync`, замок держится; регистрация в `ApplicationSetup` · файлы: `Features/Cards/LinksFinish.cs`, `ApplicationSetup.cs` · проверка: сборка; сценарно — в T21
- [ ] T19 — Срез `ProposeLinks`: `Command`, `Handler` по шагам 1–10 плана (свежее чтение, правило, ИИ, разбор, сверка, слияние, отбор, замки имён с применением решений, снятие следов, запись, ответ); адрес `POST /api/knowledge/{id:int}/links` (`bool? dry`, `ApplicationStopping`, оба 409 в описании, пример); `.http` · файлы: `Features/Cards/ProposeLinks/Command.cs`, `Atlas.Api/Features/Cards/ProposeLinks/Endpoint.cs`, `Atlas.Api/Atlas.Api.http` · проверка: `LinksTests` (К 1) — 200, `card` пусто, пути с семейством, видом, утверждением; одна `generation` `links`/`product-links-1`, по `link`, `claim` (`ai_created`), `reconciliation` на связь; все `origin = ai`; `GET` после — те же пути; одна годная связь — записана одна
- [ ] T20 — `ConfirmedTests` сценарно (К 2) и `LinksRepeatTests` (К 3): четыре цели — `wikipedia`/`author` → `true`, новое имя и прежнее `ai` → `false`, то же в `GET`; второй `POST` — те же пути, `dry = false`, ИИ и строки прежние; звезда со статьёй и звезда с карточкой — ИИ не вызван; «согласие с `GET`» — `ways` равны и не пусты · проверка: тесты зелёные
- [ ] T21 — `LinksRaceTests` (К 4), `LinksCommitTests` (находка 3: `LoseConfirmation`, `FailBeforeCommit`, `CommitLate`), `LinksDeadlineTests` (находка 4), `LinksNewNameRaceTests` (находка 2: две звезды одно новое имя; предложение против карточки) · проверка: ИИ остановлен в `AiBefore` — `GET` отдаёт `linksWriting = true`, `cardWriting = false`; заслонка отпущена — первый `POST` 200, `GET` — оба `false`; 409 `links-in-progress`/`card-in-progress` в обе стороны (в т. ч. `…/card/more`), ни в одном ответе оба знака не истинны, ИИ вызван один раз; `LoseConfirmation` → 200 и пути в `GET`; `FailBeforeCommit` → 500, строк нет, след на месте, повтор зовёт ИИ; `CommitLate` — всё время, пока исход не установлен, `linksWriting = true` и второй `POST` 409 `links-in-progress`, `CallsOf("links") = 1`, после заслонки — 200; срок в `BeforeCommit` → 504, `AtlasRowsAsync` прежнее, след на месте, `linksWriting` погас; новое имя — одна строка `knowledge`, обе связи ведут к ней
- [ ] T22 — `LinksDropTests`, `LinksErrorTests` (К 5), `LinksTraceTests` (К 7), `LinksDryTests` (К 8) · проверка: два названия одного знания — одна связь; сама звезда отброшена, `ck_link_not_to_itself` цел; шестой цели нет в `link`/`reconciliation`/`knowledge`; ни одной годной — 502, `AtlasRowsAsync` прежнее; часы за 190 с — 504; 404; след той же цели и вида снят, связь записана, сбой фиксации — откат, след на месте; пробный прогон (и `ForceDryFactory`, и `?dry=true`, у звезды заведён действующий след) — `dry = true`, `to` пусто, `confirmed = false`, строк не прибавилось, `retired_at` следа прежнее (пусто), во время прогона `linksWriting = true`
- [ ] T23 — Строка журнала `ClaudeCliGateway`: `AI {Purpose}: {DurationMs} ms, exit {ExitCode}, {Chars} chars` · файлы: `Atlas.Infrastructure/Ai/ClaudeCliGateway.cs` · проверка: `ClaudeCliGatewayTests` — строка несёт длину, содержимого ответа в журнале нет (К 11, находка 8)
- [ ] T24 — `openapi/v1.json` заново; `ContractTests` — четырнадцатый адрес в списке, `ProposeLinks` в теории схем записи; `DocumentationTests` — операция `ProposeLinks` в перечне, оба кода 409 · файлы: `openapi/v1.json`, `ContractTests.cs`, `DocumentationTests.cs` · проверка: `ContractTests`, `DocumentationTests` (новый адрес: `summary`, параметры, 403/404/409/502/504, пример); весь набор зелёный; сообщение сессии неба (OpenAPI на main)

## П5 — карточка после предложенных связей (UC-2; К 9, 10)

После П4.

- [ ] T25 — `CardSource.Proposed`, `CardSourceReader` заполняет его (действующие связи `links`, порядок компаса, названия целей) · файлы: `Features/Cards/CardSource.cs`, `ICardSourceReader.cs`, `Atlas.Infrastructure/Readers/CardSourceReader.cs` · проверка: `CardSourceReaderTests` — список пуст без связей и полон с ними
- [ ] T26 — `CardPrompt` версии `product-card-2`, блок «Proposed earlier» только при непустом списке; литерал `product-card-1` в тестах → `CardPrompt.Version` там, где речь о текущей версии · файлы: `Features/Cards/Ai/CardPrompt.cs`, тесты · проверка: `CardPromptTests` — без списка текст равен прежнему, со списком блок есть
- [ ] T27 — Описания 409 у `…/card` и `…/card/more`: оба кода; `openapi/v1.json` заново; `DocumentationTests` проверяет оба кода 409 у всех трёх адресов · файлы: `Atlas.Api/Features/Cards/WriteCard/Endpoint.cs`, `WriteMore/Endpoint.cs`, `openapi/v1.json` · проверка: `ContractTests`, `DocumentationTests`
- [ ] T28 — `CardAfterLinksTests`, `MoreAfterLinksTests` (К 9) · проверка: запрос карточки после связей содержит «Proposed earlier» с целями и `product-card-2`; после записи предложенные сняты (`retired_at`, строки и `ai_created` на месте), `ways` = связи карточки; «ещё» цель снятой предложенной связи отбрасывает; прежние тесты карточки зелёные

## П6 — записанные ответы и засев копий (для F002 1.2, критерий 14)

П6а пишется одновременно с П4–П5 (после П1); П6б — после П4 **и** П6а (T31 читает файлы T29 и зовёт засев T30).

- [ ] T29 — П6а: `replay/links-any.json`, `links-slow.json`, `links-slow-2…5.json`, `links-broken-then-ok.json`, `card-slow-3.json`, `card-slow-4.json` (J2 — «Ветер», номер по копии) по таблице плана «Записанные ответы» · файлы: `Atlas.Tests/replay/` · проверка: файлы — валидный JSON, ключи — названия из таблицы
- [ ] T30 — П6а: `replay/links-stars.sql` (знания, имена с `atlas.norm`, посещения 1 января 2026, всё «если ещё нет»), `tools/Seed-Replay.ps1` (только `atlas_test`/`atlas_try`/`atlas_qa` с отметкой копии, самопроверка звёзд неба и строк имён), вызов из `Deploy-Qa.ps1`; раздел README «Proposed links (`links-*`)» · файлы: `Atlas.Tests/replay/`, `src/tools/` · проверка: `Seed-Replay.ps1 -Database atlas_test` дважды — второй раз ничего не меняет, самопроверка проходит; на `atlas_probe` — отказ до любого SQL
- [ ] T31 — П6б: `LinksReplayFilesTests` — каждый `links-*` читается, выбирается по своему ключу и разбирается; у `links-broken-then-ok` первый ответ не разбирается, второй разбирается · проверка: тест зелёный; затем засев `atlas_test` и весь набор — тесты, считавшие звёзды, посещения или след абсолютным числом, переведены на счёт «от того, что было»
- [ ] T32 — Набор для сессии неба: `atlas_try` — `New-Copy.ps1 -Name atlas_try -Force` → `migrate --database atlas_try` → `Seed-Replay.ps1 -Database atlas_try`; экземпляры 5091 (`atlas_test`) и 5093 (`atlas_try`) **перезапущены** после засева (счётчик `answers` живёт в процессе); номера — в README; сообщение сессии неба · проверка: на 5091 и на 5093 `GET /api/sky` содержит R–R5, S, J2; `GET /api/knowledge/{R}` — `card` пусто, `ways` пусты. `POST …/links` на переданных экземплярах не шлётся: он расходует ответы (`ReplayGateway.cs:71-74`), а S должна ответить 502 первой сессии неба; порядок ответов S проверяет только T31

## П7 — завершение (сессия бэкенда)

Репетиция идёт на свежей копии в любое время; рабочая база — только шагом выпуска автора.

- [ ] T33 — Репетиция: `backup.ps1 -Scope author`, `verify.ps1`; `New-Rehearsal.ps1` из этой копии; `Compare-Content.ps1` до/после, `migrate` (SQL — в файл), `migrate --compare` — «No differences.»; SQL прочитан глазами — ровно две команды и строка истории (стандарт базы, 8.5) · проверка: итог в «Что всплыло»
- [ ] T34 — Выпуск, шаг 1: `product` (5090) остановлен с ведома «Управления разработкой» **до** копии; затем свежая `backup.ps1 -Scope author` и `verify.ps1` (запись на 5090 после копии T33 могла идти — копия T33 для выпуска не годится); пока миграция не кончилась, 5090 не запускается · проверка: копия проверена; без неё T35 не начинается
- [ ] T35 — Выпуск, шаг 2 (план, «Данные», шаги 7–8): `Compare-Content -Database atlas_probe` до/после, `migrate --database atlas_probe`, `--compare`; новая копия слоя автора и её `verify.ps1` · проверка: «No differences.», в истории пять строк, копия после миграции проверена
- [ ] T36 — Копии после выпуска: `atlas_rehearsal` удалена; `atlas_seed` (`New-Seed.ps1 -Force`), `atlas_test`, `atlas_try` (`New-Copy.ps1 -Force` + `migrate` + `Seed-Replay.ps1`), `atlas_qa` через `Deploy-Qa.ps1` с предупреждением тестировщику; экземпляры 5091 и 5093 перезапущены · проверка: самопроверка засева на каждой; `GET /api/sky` на 5091 и 5093 — R–R5, S, J2; новые номера — в README и сессии неба
- [ ] T37 — Реестры: TD-58, TD-59 закрыты; TD-38 — срок «до следующей правки таблиц `generation` или `link_kind`»; TD-29 — `linksWriting`; TD-62 — как заведён · файлы: `docs/tech-debt.ru.md` · проверка: строки в реестре
- [ ] T39 — Наблюдение (риск 1 плана, не условие приёмки): `POST …/links?dry=true` настоящим ИИ на 5092 для десяти звёзд «вне реестра» — доля годных связей и доля целей с `confirmed` · проверка: числа в «Что всплыло»; мало попаданий — `product-links-2` без изменения спеки
- [ ] T40 — Наблюдение (риск 2 плана, не условие приёмки): на `atlas_try` пробная карточка настоящим ИИ до связей; связи записаны на 5093 записанным ответом; пробная карточка той же звезды настоящим ИИ на непишущем экземпляре на `atlas_try` (тестовый порт, §172) · проверка: сколько связей карточки повторяют предложенные цели — в «Что всплыло»
- [ ] T38 — Наблюдение критерия 11 на `product-test-ai` (5092, копия): `POST …/links?dry=true`, вопрос и карточка того же знания; время и длина из строки журнала · проверка: три строки в журнале прогона (не условие приёмки)

## Завершение

- [ ] Сборка без предупреждений, все тесты проходят; `MethodLengthTests` и `ArchitectureTests` без новых исключений.
- [ ] Пишущие сценарии проверены на экземпляре, который писать не может.
- [ ] Агент `spec-reviewer` запущен; его доклад приложен к сообщению «Управлению разработкой».
- [ ] Тестировщик (AtlasReality-QA) прошёл спеку без открытых `blocker` и `major`.
- [ ] Статус спеки — «реализована»; реестр спек обновлён.

## Что всплыло по ходу

Находки, которых нет ни в спеке, ни в плане: что найдено и что с этим сделано.
