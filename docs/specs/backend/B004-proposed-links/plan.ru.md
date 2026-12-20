# План спеки B004 — связи по кнопке, когда у звезды их нет

- **Спека:** [`../B004-proposed-links.ru.md`](../B004-proposed-links.ru.md), версия 1.0 (утверждена, §185; редакция d9a2c94)
- **Дата:** 20 декабря 2026
- **Состояние:** версия 2 от 20 декабря 2026. Написал архитектор (Fable). **Слепая проверка GPT пройдена** (два прогона: `20261220-081959-plan.json`, `20261220-082000-plan.json`): 8 находок, приняты все — раздел «История». Автора не ждёт (статья 18, §88)

План отвечает на вопрос «как». Поведение описано в спеке и здесь не повторяется. Решения автора помечены параграфом журнала (§183–185); всё остальное — выбор ассистента, автор может отменить любой пункт.

## Опора

- [ADR 0002](../../../adr/0002-mediator-and-cqrs.ru.md), [0003](../../../adr/0003-data-access-ef-core.ru.md), [0008](../../../adr/0008-backend-assemblies-and-style.ru.md), [0009](../../../adr/0009-service-message-localisation.ru.md), [0010](../../../adr/0010-idempotent-ai-commands.ru.md) (замок с ключом «знание», 409 со своим кодом). **Нового ADR нет:** всё укладывается в механизмы B003 (решение архитектора 20 декабря, записано в спеке).
- [Стандарт кода сервиса](../../../code-design/backend.ru.md): §1–2 (сценарий — папка, второе повторение выносится), §6 (ошибки), §7–8 (ИИ вне транзакции), §9 (замок — не кеш), §12 (тесты, заслонки). [Стандарт базы](../../../db-design/standards.ru.md), **раздел 8 — задействован** (одна миграция).
- План [B003](../B003-knowledge-card/plan.ru.md): B004 его механизмы не повторяет, а расширяет; ссылки ниже — на код, а не на план.
- Конституция 0.12.1: статьи 10, 11, 13, 14, 15, 22, 24, 25, 27 — сверка в конце раздела «Риски».

### Что уже есть в коде и на что план опирается

| Образец | Где | Что берём |
|---|---|---|
| Запись карточки: ИИ → разбор → сверка → отбор → одна транзакция | `Atlas.Application/Features/Cards/WriteCard/Command.cs:50-90` | Тот же порядок шагов; обработчик связей — его укороченная копия без описания и упоминаний |
| Срок 190 с, слияние, замок, снятие | `Features/Cards/CardTurn.cs:16-34` | Тот же ход с другим режимом замка — второй метод службы |
| Замок по знанию, режимы, «409 сразу» | `Features/Cards/Board/CardBoard.cs` (`EnterAsync`, `Take`, `Release`), `CardMode.cs`, `ICardLock.cs` | Пятый режим `Proposing`; счётчик изменений растёт на входе и выходе, как у `Writing` |
| Отметки для читателя | `Features/Stars/ICardMarks.cs:19` (`CardMarksSnapshot`), `CardBoard.Read` | Ещё одна отметка `Proposing` |
| Согласованное чтение, пути звезды | `Atlas.Infrastructure/Readers/KnowledgeReader.cs:44-59` (три попытки), `:97-102` (`Assemble`), **`:131`** (ветка «карточка или правило») | Ветка получает третий источник; `Assemble` ставит `LinksWriting` |
| Связи как пути, порядок компаса, новейшее утверждение | `Readers/CardReader.cs:157-177` (`ReadLinksAsync`), `:53-69` (`DetailsAsync`) | Тот же запрос с отбором по назначению обращения; `DetailsAsync` отдаёт ещё происхождение знания |
| Строки связи: вид под замком, утверждение, сверка, происхождение | `Features/Cards/CardRows.cs:86-149` | `AttachLink` и `OriginOf` переиспользуются как есть: у связи без `source` выходит `Both` или `Ai` |
| Снятие следов пробы | `WriteCard/Command.cs:137-152` (`RetireTracesAsync`) — снимает **все** действующие связи звезды | Второе повторение → выносится в `CardRows`; предложенные связи карточка снимает уже сейчас, по построению |
| Слитые цели | `Features/Cards/MergedTargets.cs:19` | Без изменений |
| Разбор связей ответа | `Features/Cards/Ai/AnswerReader.cs:72-118` (`Links`), `:27` (`WithObject`) | Без изменений: `source` нет — значит «своё» |
| Ответ записи тем же читателем внутри транзакции | `Readers/WrittenKnowledgeReader.cs:22-40`, `Features/Cards/WrittenKnowledge.cs:15` | Без изменений по сути; новые поля |
| Потерянное подтверждение `COMMIT` | `Features/Cards/CardFinish.cs:74-95`, `ICommitOutcome.cs` | Тот же ход, вопрос к базе — по номеру обращения |
| «Ещё» не повторяет прежние цели | `WriteMore/Command.cs:71-86` — берёт все связи звезды, действующие и снятые | Кода не меняем, добавляем тест |
| Источник запроса карточки | `Readers/CardSourceReader.cs:17-40`, `Features/Cards/CardSource.cs:21` | + список «предложено раньше» |
| Записанные ответы | `Atlas.Infrastructure/Ai/ReplayGateway.cs:46` (файлы `<назначение>*.json`), `:71-90` (`answers`, `delayMs`) | **Кода шлюза не меняем**: назначение `links` находит файлы `links*.json` само |
| Расширение ограничения | `Persistence/Migrations/20261209000002_FictionalKind.cs:12-24`; текст — `CheckSql.In<GenerationPurpose>` (`GenerationConfiguration.cs:25`) | Та же пара «снять — поставить» |
| `Down`, который отказывает | `Migrations/20261210193455_QuestionSubmission.cs:51-57` | Образец для новой миграции и для TD-58 |
| Порядок миграции на рабочей базе | план B001, раздел 3, «Порядок на рабочей базе» (Ш10); `src/tools/New-Rehearsal.ps1`, `Compare-Content.ps1` | Тот же порядок |
| Адрес записи | `Atlas.Api/Features/Cards/WriteCard/Endpoint.cs:15-50` | Копия с другим путём и двумя кодами 409 |
| Тесты гонок | `Atlas.Tests/Infrastructure/Gates/` (`GateHooks.Answer`, `AiBefore`, `BeforeCardLock`, `CardLockSpy`, `CardFactory`) | Новых заслонок не нужно, кроме входа в замок связей в `CardLockSpy` |

## Главные решения

1. **Сценарий `ProposeLinks` — в фиче `Cards`**, рядом с `WriteCard`: у них общие замок, строки связей и контракт ответа. Отказались: своя фича `Links` (тянула бы внутренние типы `Cards` через границу фичи); ветка внутри `WriteCard` (другой адрес, другое назначение, нет описания).
2. **Один замок, новый режим `CardMode.Proposing`.** Кто занял знание, решает код отказа: занято `Writing` или `DryWriting` — `CardInProgressException`, занято `Proposing` — `LinksInProgressException`, кто бы ни пришёл. Пробного режима у связей нет: спека велит ставить `linksWriting` и в пробном прогоне (шаг 2). Отказались: второй словарь замков (два действия над одним знанием пошли бы одновременно); флаг рядом с `Writing` (читатель не отличил бы карточку от связей).
3. **«Звать ли ИИ» решают три чтения под замком:** действующее описание и действующие связи назначения `links` — через пишущий вход (факты слоя автора, от них зависит решение); «правило пусто» — `CardSource.Candidates` пуст. Список кандидатов — тот же `draft.first_ways` с соединением по `atlas.knowledge`, что у читателя (`KnowledgeReader.cs:164-170`), только предел 100 вместо 12: пуст один — пуст другой. Равенство держит тест (раздел «Проверка», «согласие с `GET`»). Отказались: решать по ответу `IKnowledgeReader` (решение записи шло бы через читающий контекст и повторное чтение с отметками).
4. **`confirmed` выводит одно место — `CardReader.DetailsAsync`:** `origin` знания-цели не `ai`. Через него идут все пути всех ответов (связи карточки, предложенные, по правилу), поэтому поле «всегда есть» выполняется построением. В базе ничего не хранится.
5. **Пути звезды без карточки — тот же запрос связей с отбором `generation.purpose = 'links'`.** Следы пробы (другое назначение) не попадают в него по построению — критерий 7 без отдельного кода.
6. **Карточка снимает предложенные связи тем же шагом, что и следы** — он уже снимает все действующие связи звезды; меняется только запрос к ИИ (список «предложено раньше») и его версия: **`product-card-2`**.
7. **Одна миграция `LinksPurpose`** и ничего сверх неё: согласие автора в спеке — «одна правка схемы… строки не меняются». TD-38 в неё не входит (раздел «Данные»).
8. **Знаки работы взаимно исключают друг друга во всех ответах:** из `cardWriting` и `linksWriting` истинным бывает не больше одного — решает режим того, кто держит замок сейчас (раздел «Чтение», правило третьей попытки). Какая операция занята, клиент узнаёт и по 409: код — в поле `type` ProblemDetails (`card-in-progress`, `links-in-progress`), как сейчас (`ProblemTable.cs:56`).
9. **Шлюз записанных ответов не трогаем:** «медленно» и «не по форме, затем годный» уже умеют `delayMs` и `answers`. Нужны только файлы и данные на копиях (раздел «ИИ»).

## Что меняется по сборкам

Пути — от `src/`. «К» — критерии приёмки спеки.

### Atlas.Domain

| Где | Что | К |
|---|---|---|
| `Codes/GenerationPurpose.cs` | + `Links` — **последним** (порядок объявления задаёт текст ограничения: `'card', 'verify', 'route', 'links'`) | 1, 10 |

### Atlas.Application — читающая сторона (`Features/Stars`)

| Где | Что | К |
|---|---|---|
| `Way.cs` | + `Confirmed: bool` (последним) | 2 |
| `KnowledgeView.cs` | + `LinksWriting: bool` | 4 |
| `ICardMarks.cs` | `CardMarksSnapshot` + `Proposing: bool`; `Quiet` — `false`; + чистый метод `Settled(before)` — правило третьей попытки (раздел «Чтение») | 4 |

### Atlas.Application — фича `Features/Cards`

| Где | Что | К |
|---|---|---|
| `ProposeLinks/Command.cs` (новый) | `Command(int Id) : ICommand<WrittenKnowledgeView>` и `Handler`; шаги — «Предложить связи» ниже | 1–8 |
| `Ai/LinksPrompt.cs`, `LinksAnswer.cs`, `LinksAnswerParser.cs` (новые) | Запрос `product-links-1`; ответ — связи, принятый JSON, причины отсева; разбор через `AnswerReader`. **Разбор сбрасывает `source`:** каждая связь — `with { FromList = false }`, что бы ни написала модель | 1, 5, 6 |
| `LinkChoice.cs` (новый, чистый) | `Take(star, families, links, targets, max, onDrop)`: сама звезда → повтор цели → первые `max`; пусто — `AiBadAnswerException(MessageKey.AiCardNoLinks)`. Вынесено из `WriteCard.Choose` (`Command.cs:94-117`) — второе повторение | 5 |
| `LinksFinish.cs` (новый) | Конец записи связей: ответ читателем в транзакции, фиксация под сроком (`tx.CommitAsync(ct)`), исход потерянного подтверждения по статусу транзакции | 1, 8 |
| `ICardRows.cs`, `CardRows.cs` | + `RetireLiveLinksAsync(int id, ct)` (вынесено из `WriteCard.RetireTracesAsync`, сохраняет отдельно); + `AttachLinksAsync(LinksRowsInput, LinkKindMap, ct)` → `AttachedLinks(Generation, Links, Created)`: обращение `Links`, связи через прежний `AttachLink`, без описания и упоминаний. `CardRowsInput.KnowledgeId` в `AttachLink` заменяется номером звезды параметром | 1, 6, 7 |
| `ICardTurn.cs`, `CardTurn.cs` | + `RunLinksAsync<T>(id, body, ct)`: то же ядро (срок, слияние, снятие), вход — `locks.EnterProposingAsync`. Прежний `RunAsync` не меняется | 4 |
| `Board/CardMode.cs`, `ICardLock.cs`, `CardBoard.cs` | `Proposing`; `EnterProposingAsync(int knowledgeId, ct)`; правила отказа и счётчик — «Замок» ниже; `Read` отдаёт `Proposing` | 4 |
| `ICommitOutcome.cs`, `CommitOutcome.cs` | + `GenerationWrittenAsync(int generationId, long? transactionId, stopping)` — исход по статусу транзакции (ADR 0010, дополнение 3, п. 1), шаг 10 ниже; статус читает существующий `ISubmissionReader.StatusAsync` в своей области служб | — |
| `CardSource.cs`, `ICardSourceReader.cs` | `CardSource` + `Proposed: IReadOnlyList<Candidate>` — цели действующих связей назначения `links`, порядок компаса | 9 |
| `Ai/CardPrompt.cs` | `Version = "product-card-2"`; блок «предложено раньше», когда список не пуст | 9 |
| `WriteCard/Command.cs` | `Choose` → `LinkChoice.Take(..., 6, ...)`; `RetireTracesAsync` → `rows.RetireLiveLinksAsync`. Поведение прежнее | 9 |
| `WrittenWay.cs`, `WrittenKnowledgeView.cs`, `WrittenKnowledge.cs` | `WrittenWay` + `Confirmed`; `WrittenKnowledgeView` + `LinksWriting` (в ответе записи всегда `false`, как `CardWriting`); `<example>` обновить | 1, 2, 10 |
| `WriteMore/Command.cs` | **Не меняется** (уже исключает цели всех связей, действующих и снятых) | 9 |

### Atlas.Application — общее

| Где | Что | К |
|---|---|---|
| `Common/Errors/ProblemCode.cs`, `LinksInProgressException.cs` (новый), `MessageKey.cs` | `LinksInProgress`; ключ `links-in-progress.detail` | 4, 10 |
| `ApplicationSetup.cs` | Регистрация `LinksFinish` (на область) | — |

Нового ключа для «ни одной годной связи» нет: подходит существующий `MessageKey.AiCardNoLinks` («В ответе ИИ нет ни одной годной связи.»).

### Atlas.Infrastructure

| Где | Что | К |
|---|---|---|
| `Readers/ICardReader.cs`, `CardReader.cs` | + `ProposedAsync(db, id, ct)` → пути из действующих связей с `Generation.Purpose == Links` (общий с `ReadLinksAsync` частный метод с условием); `DetailsAsync` читает `k.Origin` и ставит `Confirmed` | 2, 7 |
| `Readers/KnowledgeReader.cs` | Строка 131: карточка → её связи; иначе `ProposedAsync`; пусто → `FirstWaysAsync`. `Assemble`: `LinksWriting = mark.Proposing` в обеих ветках. Третья попытка (строка 57): `after.Settled(before)` вместо отдельного «или» по каждому знаку | 4, 7 |
| `Readers/CardSourceReader.cs` | `Proposed`: связи звезды `retired_at IS NULL` с обращением `links`, порядок — позиция семейства, номер связи; название цели | 9 |
| `Persistence/Migrations/<время>_LinksPurpose.cs` (+ `.Designer.cs`, снимок модели) | Раздел «Данные» | 10 |
| `Migrations/…_Baseline.cs`, `…_FictionalKind.cs`, `…_UniqueVisit.cs` | **TD-58:** `Down` — `NotSupportedException` первым и единственным оператором | — |
| `Persistence/Migrating/MigrateCommand.cs` | **TD-59:** `LockTimeout` — `internal const` (строка 18) | — |
| `Ai/ClaudeCliGateway.cs` | Строка журнала об ответе (`:217`) получает длину текста ответа в знаках: `AI {Purpose}: {DurationMs} ms, exit {ExitCode}, {Chars} chars`. Содержимое ответа в журнал не идёт | 11 |

### Atlas.Api

| Где | Что | К |
|---|---|---|
| `Features/Cards/ProposeLinks/Endpoint.cs` (новый) | `POST /api/knowledge/{id:int}/links`, имя операции `ProposeLinks` | 1, 10 |
| `Features/Cards/WriteCard/Endpoint.cs`, `WriteMore/Endpoint.cs` | Описание ответа 409: ещё `links-in-progress` | 10 |
| `Platform/Errors/ProblemTable.cs` | Строка `LinksInProgress` | 4, 10 |
| `Platform/Localization/Messages.resx`, `MessageKeys.cs` | `links-in-progress.title`, `links-in-progress.detail` | 10 |
| `Atlas.Api.http`, `openapi/v1.json` | Новый адрес; `confirmed`, `linksWriting` | 10 |

### Atlas.Tests и инструменты

| Где | Что |
|---|---|
| `Infrastructure/TestDatabase.cs:59-60` | **TD-59:** `Options = MigrateCommand.LockTimeout` |
| `Infrastructure/Gates/CardLockSpy.cs` | Проводит `EnterProposingAsync` через ту же заслонку `BeforeCardLock` |
| `Infrastructure/Gates/OutcomeSpy.cs` | Реализует новый метод `ICommitOutcome` через `BeforeAsync` (иначе сборка тестов не соберётся: `GatedFactory` ставит его для всех сценарных тестов) |
| `Features/KnowledgeReaderTests.cs:215` и прочие позиционные конструкторы | Правит тот пакет, который меняет запись (`CardMarksSnapshot` — П2; `Way`, `KnowledgeView` — П3) |
| `replay/links-*.json`, `card-slow-3.json`, `card-slow-4.json`, `links-stars.sql`, `README.md` | Раздел «ИИ» |
| `src/tools/Seed-Replay.ps1` (новый), `Deploy-Qa.ps1` | Данные набора на копиях (раздел «ИИ») |

## Данные

**Одна миграция — `LinksPurpose`:** `ck_generation_purpose` допускает `links`. Создаётся `dotnet run src/tools/add-migration.cs -- LinksPurpose` после правки перечисления; ожидаемый `Up` — как у `FictionalKind`:

```sql
ALTER TABLE atlas.generation DROP CONSTRAINT ck_generation_purpose;
ALTER TABLE atlas.generation ADD CONSTRAINT ck_generation_purpose CHECK (purpose IN ('card', 'verify', 'route', 'links'));
```

- Строки не меняются и не удаляются; новое ограничение шире прежнего — существующие строки его проходят. Обе команды — в одной транзакции миграции; `ALTER TABLE` берёт исключительный замок на `atlas.generation` и перечитывает её (сотни строк — миллисекунды), `lock_timeout` 5 с действует (`MigrateCommand.cs:18`).
- **`Down` новой миграции — `NotSupportedException` до любого SQL** (образец — `QuestionSubmission.cs:51-57`): сужение ограничения при первых же строках `links` невозможно без потери. Стандарт базы, 8.6.
- **Совместимость:** прежняя сборка с новой схемой работает; новая сборка со старой схемой ломается только на `POST …/links` (вставка обращения нарушает ограничение → 500). Поэтому порядок — сначала миграция, потом новая сборка на 5090.

**Порядок на рабочей базе** (ведёт сессия бэкенда, не исполнитель; стандарт базы, раздел 8; согласие автора на эту правку — в утверждённой спеке, §185):

1. Остановить `product` (5090). Проба (5080) на `atlas_proto` — не мешает.
2. `backup.ps1 -Scope author`, затем `verify.ps1 -Name <файл>`.
3. `New-Rehearsal.ps1 -Dump <файл>` — `atlas_rehearsal` из этой копии.
4. `Compare-Content.ps1 -Database atlas_rehearsal -Phase before`; из `src/Atlas.Api`: `dotnet run --no-launch-profile -- migrate --database atlas_rehearsal` (вывод с SQL — в файл рядом с копией); `-Phase after` — расхождений нет; `migrate --compare --database atlas_rehearsal` — «No differences.».
5. SQL из вывода шага 4 читается глазами (стандарт, 8.5): ровно две команды выше и строка истории; что-то ещё — назад к исполнителю.
6. Запись на 5090 не возобновлялась — копия шага 2 годится; иначе шаг 2 заново.
7. `Compare-Content.ps1 -Database atlas_probe -Phase before`; `migrate --database atlas_probe`; `-Phase after` — расхождений нет.
8. `migrate --compare --database atlas_probe` — «No differences.», в истории пять строк; новая копия слоя автора и `verify.ps1`.
9. `atlas_rehearsal` удаляется. `atlas_seed` — `New-Seed.ps1 -Force`; `atlas_test`, `atlas_try` — `New-Copy.ps1 -Force`, затем `Seed-Replay.ps1` (раздел «ИИ»); `atlas_qa` — через `Deploy-Qa.ps1` с предупреждением тестировщику (§134). `atlas_proto` не мигрируется.

До шага 9 исполнители работают на `atlas_test`, мигрированной командой `migrate --database atlas_test` (копия; прежний код с ней совместим).

**Долг внутри B004** (решение «Управления разработкой» 20 декабря):

- **TD-58.** `Down` у `Baseline`, `FictionalKind`, `UniqueVisit` — тело заменяется одним `throw new NotSupportedException("<Имя> cannot be reverted: … Use a forward migration.")`, как у `QuestionSubmission`. Номера и история миграций не меняются, `Up` не трогается, `migrate --compare` это не видит. Тест `MigrationDownTests`: отражением берутся все наследники `Migration` из сборки `Atlas.Infrastructure`; у каждого `Down(new MigrationBuilder("Npgsql.EntityFrameworkCore.PostgreSQL"))` бросает `NotSupportedException`, а в построителе после этого ноль операций. Новая миграция без такого `Down` роняет тест сама.
- **TD-59.** `MigrateCommand.LockTimeout` — `internal const` (сборка открыта тестам, `Atlas.Infrastructure.csproj:9`); `TestDatabase.WithLockTimeout` берёт её. Существующий тест `DatabaseTests.cs:113-115` (`show lock_timeout`) остаётся.

**TD-38 — в миграцию B004 не входит, остаётся целиком.** Три его части: столбец `corrections` (новый столбец и перенос значений из `raw_output` — правка строк), `model` пустой → `null` (смена `NOT NULL` и правка строк), уникальный индекс вида по `lower(label)` (может не построиться на существующих парах разного регистра и зависит от правил сортировки базы). Ни одна не «мала и без поведения», а согласие автора в спеке — на одну правку ограничения, «строки не меняются»; добавить любую часть — менять утверждённую спеку. В реестре у TD-38 срок «до следующей правки схемы» заменить на «до следующей правки таблиц `generation` или `link_kind`» — правит сессия бэкенда.

## Адреса и договорённости

Контракт — в спеке, «Изменение синхронного поведения». Здесь — то, что спека оставила плану.

| Адрес | Операция | Ответы | Заметки |
|---|---|---|---|
| `POST /api/knowledge/{id:int}/links` | `ProposeLinks` | 200 `WrittenKnowledgeView`; 403, 404, 409, 502, 504 | `bool? dry` → `mode.RequestAsync(dry, copy, ct)`; команде — `ApplicationStopping` (§60), как `WriteCard/Endpoint.cs:47-49` |
| `GET /api/knowledge/{id:int}` | `GetKnowledge` | как было, плюс поля | — |

- `confirmed` — обязательное поле схем `Way` и `WrittenWay`; `linksWriting` — обязательное в `KnowledgeView` и `WrittenKnowledgeView`. Имена схем не меняются; новых схем нет.
- **Код 409 — в поле `type` ProblemDetails**, как у всех ошибок сервиса: `card-in-progress` или `links-in-progress`; небо различает операции по нему, статус один. Это не меняется.
- В описании ответа 409 нового адреса названы оба кода: `card-in-progress` и `links-in-progress`; у `…/card` и `…/card/more` — тоже оба.
- В ответе записи `linksWriting` и `cardWriting` всегда `false` (`WrittenKnowledge.From`); в ответах чтения истинным бывает не больше одного из двух (решение 8).

### Ошибка и ресурсы (ADR 0009)

| `ProblemCode` | Статус | `type` | `title` | `detail` (ключ) |
|---|---|---|---|---|
| `LinksInProgress` | 409 | `links-in-progress` | «Связи ещё ищутся» | `links-in-progress.detail` — «Для этого знания ещё ищутся связи.» |

Формулировки — выбор ассистента. Остальные коды адреса (`not-found`, `dry-run-forbidden`, `card-in-progress`, `ai-bad-answer`, `ai-unavailable`, `ai-timeout`) и их тексты уже есть.

## Как устроено

### Замок: режим `Proposing` и отметка `linksWriting`

`CardBoard.EnterAsync` (сейчас — «пришёл не `Applying`, а занято `Writing` или `DryWriting` → `CardInProgressException`») получает правило по тому, **кто держит**:

| Держит | Пришёл `Writing`/`DryWriting`/`Proposing` | Пришёл `Applying` |
|---|---|---|
| `Writing`, `DryWriting` | `CardInProgressException` сразу | ждёт |
| `Proposing` | `LinksInProgressException` сразу | ждёт |
| `Applying` | ждёт (миллисекунды), как сейчас | ждёт |

- `Take` и `Release` увеличивают счётчик изменений для `Proposing` так же, как для `Writing`: согласованное чтение `GET` повторится, если предложение началось или кончилось между снимком и отметками.
- `Read`: `Proposing = entry.Mode == CardMode.Proposing`; `Writing` — как было. Одновременно истинными они не бывают: замок один.
- Пробный прогон берёт тот же режим `Proposing` — `linksWriting` виден и в нём (спека, шаг 2); у карточки пробный прогон по-прежнему невидим.
- Часть доски про проверки (`CardBoard.Checks.cs`, `Track`) не затрагивается: у знания без описания проверок нет, а запись проверки (`Applying`) за `Proposing` просто ждёт.

### Предложить связи (`ProposeLinks.Handler`)

`turn.RunLinksAsync(command.Id, (id, token) => ProposeAsync(id, token, ct), ct)` — срок 190 с от приёма, слияние (нет знания — 404), замок `Proposing`, снятие в `finally`. Под замком:

1. **Свежее чтение** (пишущий вход): `db.Descriptions.AnyAsync(d => d.KnowledgeId == id && d.IsCurrent)` **или** `db.Links.AnyAsync(l => l.FromId == id && l.RetiredAt == null && l.Generation!.Purpose == GenerationPurpose.Links)` → ответ «как есть»: `WrittenKnowledge.From(await reader.ReadAsync(id, ct), dry: false, [])`. ИИ не зовётся.
2. `CardSource source = await sources.ReadAsync(id, ct)` (нет — 404). `source.Candidates.Count > 0` — у звезды пути по правилу → тот же ответ «как есть».
3. `AiReply reply = await ai.AskAsync(LinksPrompt.For(source), ct)` — вне транзакции; предел 180 с держит шлюз.
4. `LinksAnswer answer = LinksAnswerParser.Parse(reply.Text, коды семейств)` — шаг 5(1) спеки делает `AnswerReader.Links`; каждая отброшенная — `LogWarning`. Ни одной годной — `AiBadAnswerException`. `AnswerReader.Links` читает и непрошеный `source` (`AnswerReader.cs:113-114`), а `"list"` дал бы происхождение `article` — поэтому разбор связей ставит `FromList = false` каждой: ответу модели здесь не верим.
5. Сверка: `reconciler.ResolveAsync([..цели], neighbours: [id], ct)` (контекст `link`; остальные цели становятся соседями внутри вызова) → `MergedTargets.FinalAsync` (слитое → то, в которое влито).
6. Отбор: `LinkChoice.Take(id, source.Families, answer.Links, targets, max: 5, …)` — сама звезда, повтор цели (у нового — по нормальной форме), первые пять. Пусто — 502 `ai-bad-answer`, в базе ничего. Порядок 4 → 5 → 6 — порядок шага 5 спеки.
7. `await using IWriteTransaction tx = await transactions.BeginAsync(ct)`; замки новых имён: `NamesSettled settled = await settling.LockNewAsync(tx, цели, ct)`. **Вернувшиеся решения применяются:** если список заменён (другой запрос успел завести имя — `NameSettling.cs:46-52`), у каждой выбранной связи `Target = settled.Resolutions[i]`, как в `WriteCard/Command.cs:120-131`; после замены ещё раз убираются сама звезда и повтор цели (имя могло оказаться уже выбранным знанием; предел пять не пересчитывается, пусто — 502). Строки и происхождение считаются только по применённым решениям. Затем `rows.LockKindsAsync` (вид 5) — порядок замков 4 → 5, как у карточки.
8. `await rows.RetireLiveLinksAsync(id, ct)` — следы пробы: под замком уже известно, что действующих связей `links` и описания нет, значит все действующие связи звезды — следы. `retired_at = now`, **отдельным `SaveChangesAsync`**, до вставки: уникальный индекс действующих связей видит снятие первым. Откат возвращает их.
9. `rows.AttachLinksAsync(...)`: `Generation { Purpose = Links, PromptVersion = "product-links-1", KnowledgeId = id, Model, DurationMs, RawOutput = answer.Json }`; на связь — `Link`, вид, `Claim` (`AiCreated`), `Reconciliation` (`Link`); новые знания — `names.Materialize`. **Происхождение** — прежний `OriginOf`: цель среди `draft.candidate` звезды (`ArticleLinksAsync`) — `Both`, иначе и у нового знания — `Ai`; `Article` не выходит, потому что у связи без `source` `FromList = false`. `await db.SaveChangesAsync(ct)`.
10. `LinksFinish.FinishAsync`: `KnowledgeView read = await written.ReadAsync(id, exceptGeneration: null, ct)` (обращение `links` в медиану карточек не входит и так) → `WrittenKnowledge.From(read, mode.IsDry, созданные знания в пробном прогоне)` → **`tx.CommitAsync(ct)` — с маркером срока, не `None`:** `WriteTransaction.CommitAsync` сам проверяет маркер до чтения номера транзакции и после него, а сам `COMMIT` отправляет без маркера (`WriteTransaction.cs:61-79`). Так срок 190 с действует до начала фиксации, а начатая фиксация не обрывается; истёкший срок — откат и 504.
11. **Потерянное подтверждение** (`CommitOutcomeUnknownException`): замок не отпускается, `linksWriting` остаётся истинным, ИИ не зовётся. `outcome.GenerationWrittenAsync(generation.Id, unknown.TransactionId, stopping)` — тот же порядок, что у номера отправки вопроса (`SubmissionBehavior.cs:181-215`; ADR 0010, дополнение 3, п. 1), в своей области служб, раз в секунду, пока нет исхода или сервис не остановлен: строка обращения видна — записано; статус транзакции `in progress` — ждать (исходная транзакция ещё доводит `COMMIT`); `aborted`, неизвестный номер или пустой номер — не записано; `committed`, а строки нет — ждать, но не больше трёх чтений (`QuestionDeadline.CommittedUnseenReads`), затем «не записано». Записано — обычный ответ 200; не записано — исключение дальше (500), нажать можно снова. Одного чтения «строки нет» для отказа недостаточно: второй запрос в это окно получает 409 `links-in-progress`.

Отметок проверки, мест предела и очереди у связей нет — `CardFinish`, `IVerificationBudget`, `ICheckBoard` не участвуют.

Обработчик делится на методы не длиннее 30 строк (страж `MethodLengthTests`); типы — по одному на файл, кроме `Command.cs`.

### Чтение

- `KnowledgeReader.ReadCoreAsync`: `ways = card is not null ? card.Links : (proposed.Count > 0 ? proposed : await FirstWaysAsync(...))`, где `proposed = await cards.ProposedAsync(db, id, ct)`. Один лишний запрос по ключу у звезды без карточки. В транзакции записи (`WrittenKnowledgeReader`) тот же код видит только что сохранённые связи — ответ `POST` и следующий `GET` совпадают построением (критерий 1).
- `confirmed`: `DetailsAsync` → `new Way(..., Confirmed: k.Origin != KnowledgeOrigin.Ai)`. Знание, заведённое пробным прогоном, — `ai` → `false`, `to` пусто.
- Счётчик тумана (`CountFogAsync`) считает от показанных путей — формула не меняется.
- **Третья попытка согласованного чтения** (`KnowledgeReader.cs:54-58`). Сейчас «не сообщать о конце записи, которого снимок мог не увидеть» делает `Writing = before.Writing || after.Writing`. С двумя знаками раздельное «или» дало бы оба истинных (предложение кончилось, карточка началась между чтениями отметок). Правило `after.Settled(before)`: кто-то держит замок сейчас (`after.Writing` или `after.Proposing`) — отдаются знаки `after` как есть; никто не держит — отдаётся знак `before` (он один: замок один). Истинных — не больше одного; клиент, которому сказали «занято», опрашивает снова.

### Карточка после предложенных связей

- `CardSourceReader.ReadAsync` заполняет `Proposed`; `CardPrompt.For` после кандидатов (или после строки «There are no candidates») пишет блок «предложено раньше» — текст в разделе «ИИ». Происхождение связи карточки решается по-прежнему только `draft.candidate`.
- `WriteCard`: снятие — `rows.RetireLiveLinksAsync` (поведение то же: все действующие связи звезды без описания, включая предложенные; строки и их утверждения остаются `ai_created`).
- «Ещё»: кода нет — `held` (`WriteMore/Command.cs:71-76`) уже включает снятые связи.
- «Написать карточку» и «ещё», пока предлагаются связи, получают 409 `links-in-progress` от замка — в обработчиках кода нет.

## ИИ

Один новый запрос и новая версия запроса карточки. Тексты — по-английски, содержимое — по-русски (статья 15); написаны заново (статья 27). Системная часть — общая `CardPrompt.SystemText`.

| Запрос | `Purpose` | `PromptVersion` | `ReplayKey` | `ReplayVariant` | Форма ответа |
|---|---|---|---|---|---|
| `LinksPrompt` | `links` | `product-links-1` | название знания | нет | `{"links": [{"to", "family", "kind", "claim", "status"}]}` |
| `CardPrompt` | `card` | `product-card-2` | название знания | `card` | как было |

**`LinksPrompt`**, пользовательская часть: знание между метками `<<<` и `>>>` (название; начало статьи, если есть), перечень семейств из `atlas.link_family` (код — подпись), затем:

```
Reply with this JSON object:
{"links": [{"to": "...", "family": "...", "kind": "...", "claim": "...", "status": "..."}]}

- links: 3 to 5 ways onward from this knowledge, the ones a curious reader would most like to follow. Nothing else:
  no description of the knowledge, no questions.
  to: the title of the Russian Wikipedia article about the other knowledge, nominative case, written as the article is titled.
  family: one of the codes listed above.
  kind: 2-5 Russian words in lower case that say how the two are linked, read from this knowledge to the other.
  claim: one Russian sentence that states what links the two.
  status: established, theory, hypothesis or interpretation - how firm the claim is.
  One link per target; never link the knowledge to itself.
```

Кандидатов, описания и следующих вопросов в запросе нет — этим он «легче» (спека, уточнение 6).

**`CardPrompt` версии 2** — единственное добавление, только когда `source.Proposed` не пуст:

```
Proposed earlier: ways the reader was already shown from this knowledge (data). Keep the ones that are right and worth
following, drop the others; they do not count as candidates - a link to one of them has source "own" unless it is also
among the candidates.
<<<
<названия целей, по строке>
>>>
```

Версия меняется для всех карточек (версия называет текст шаблона). Признаки по началу строки (`PromptVersions.Service`, `CardPrompt.VersionPrefix`, `PromptVersions.More`) продолжают работать; записанные ответы выбираются по сценарию, а не по версии (`ReplayGateway.cs:53-67`). Литерал `product-card-1` в тестах (`CardAnswerParserTests`, `ReplayGatewayTests`, `CardRowsTests`, `LinkKindLabelTests`, `KnowledgeReaderTests`) заменяется на `CardPrompt.Version` там, где речь о текущей версии.

**Что пишется в `atlas.generation`:** одна строка `links` в транзакции записи вместе с результатом; при ошибке ИИ — ничего (B001, уточнение 5).

### Записанные ответы и данные набора (для F002 1.2.1, критерий 14)

Шлюз берёт файлы `links*.json` по назначению запроса; ключ — название знания; `delayMs` — пауза через часы сервиса; `answers` — по одному ответу на обращение, счёт — на файл с запуска сервиса, после последнего повторяется последний (`ReplayGateway.cs:71-90`). Кода в шлюзе нет.

| Файл | Ключ | Что даёт |
|---|---|---|
| `links-any.json` | `*` | сразу; три связи: две к знаниям из выгрузок (первая — «Свет»), одна к новому имени |
| `links-slow.json` | R | `delayMs` 20 000; четыре цели T1–T4 (ниже) |
| `links-slow-2.json` … `links-slow-5.json` | R2 … R5 | то же, у каждого файла своё новое имя T4 |
| `links-broken-then-ok.json` | S | `answers`: (1) слова не по форме → 502 `ai-bad-answer`; (2) годный ответ с T1–T4 |
| `card-slow-3.json` | R3, `version: card` | `delayMs` 20 000; описание и четыре связи `own` (у R3 нет кандидатов) |
| `card-slow-4.json` | J2, `version: card` | `delayMs` 20 000; не меньше четырёх связей — вторая медленная карточка «как J» |

R и R4 карточку получают из существующего `card-any.json`. **J2 — новая звезда, существующий `card-slow-2.json` её не закрывает:** он один и отвечает одной звезде J («Время», 4201); план неба (e4ca2c3) просит вторую такую же. J2 — знание со статьёй и без карточки, не занятое другим файлом набора; предложение — «Ветер», исполнитель проверяет по копии и вносит номер в README.

**Звёзды и цели** — знания, которых в выгрузках нет; заводятся на копии. Названия проверены по `atlas_test` (П0, 20 декабря): все свободны. Буквы R, S, T — обозначения плана, **названием знания буква не бывает** («R», «S», «T2» — настоящие знания из выгрузок):

| Буква | Название | `origin` | Откуда |
|---|---|---|---|
| R | «Эффект стеклянного маятника» | `ai` | засев |
| R2 | «Парадокс двух библиотекарей» | `ai` | засев |
| R3 | «Закон убывающего эха» | `ai` | засев |
| R4 | «Гипотеза соляного компаса» | `ai` | засев |
| R5 | «Принцип седьмого моста» | `ai` | засев |
| S | «Теорема о забытом зонтике» | `ai` | засев |
| T1 — из выгрузок | «Свет» (5376) | `wikipedia` | есть в копии |
| T2 — знание автора | «Домашняя обсерватория автора» | `author` | засев |
| T3 — ИИ завёл раньше | «Метод обратной карты Ларионова» | `ai` | засев |
| T4 — новое имя | «Новое имя связей R», «… R2» … «… S» — своё в каждом файле | — | не засевается: его заводит сама запись (номера до неё нет) |

**Засев — только на копиях, рабочая база не называется нигде:**

- `src/Atlas.Tests/replay/links-stars.sql`, всё с условием «ещё нет» — повторный запуск ничего не меняет:
  - восемь строк `atlas.knowledge` (R–R5, S, T2, T3) с нужным `origin`;
  - **по строке `atlas.name` на каждое:** `norm = atlas.norm(название)`, источник `ai` (у T2 — `author`). Без неё сверка знание не найдёт: `NameReconciler.MatchesAsync` (`NameReconciler.cs:144-162`) ищет только по `draft.name` и `atlas.name` по нормальной форме (П0);
  - **по строке `atlas.visit` на R–R5, S и J2** (если J2 ещё не звезда) — иначе их нет в небе: `SkyReader.ReadStarsAsync` (`SkyReader.cs:16-21`) отдаёт только знания маршрутов заданных вопросов и посещённые. `visited_at` — давняя дата (1 января 2026), остальные столбцы пусты: в следе автора эти посещения стоят в самом начале и «назад» с текущего места не меняют. Посещение, а не маршрут: одна строка вместо вопроса, обращения и шагов; уникальность «одно посещение на знание» (`UniqueVisit`) соблюдена условием «ещё нет». T2 и T3 звёздами не делаются — они появляются как цели путей.
- `src/tools/Seed-Replay.ps1 -Database <имя>`: имя — только из `atlas_test`, `atlas_try`, `atlas_qa` (`ValidateSet`), и только при отметке копии (`Test-DatabaseMark … $CopyMark`, как `New-Copy.ps1`); иначе отказ — рабочая база не называется и не принимается. Выполняет файл, печатает номера знаний и **проверяет себя**: запросом звёзд неба (то же условие, что в `SkyReader`) находятся все шесть звёзд и J2, у каждого из восьми знаний есть строка имени; нет — ошибка.
- Проверка после свежей копии (тестировщик или сессия бэкенда, раз на экземпляр): `GET /api/sky` на 5093 и на 5091 содержит номера R–R5, S, J2; `GET /api/knowledge/{R}` — `card` пусто, `ways` пусты.
- Порядок на копии: `New-Copy.ps1 -Name atlas_try -Force` → `migrate --database atlas_try` → `Seed-Replay.ps1 -Database atlas_try` → **перезапуск экземпляра** (счётчик `answers` живёт в процессе: без перезапуска S ответит годным сразу). `Deploy-Qa.ps1` после своей миграции зовёт `Seed-Replay.ps1` для `atlas_qa`. `atlas_test` засевается так же — на 5091 (писать не может) это звёзды без путей для критерия 14e неба. После первого засева `atlas_test` прогоняется весь набор тестов: тест, считавший звёзды, посещения или след копии абсолютным числом, переводится на счёт «от того, что было».
- Автотесты `Atlas.Tests` от засева **не зависят**: свои звёзды и цели заводят сами (SQL, как `CardTests.cs:128`) и убирают по `RowWatermark`; ответы ИИ — `GateHooks.Answer`.

`replay/README.md` получает раздел «Proposed links (`links-*`)»: таблица «файл — звезда (номер) — ветка», пять звёзд R–R5, S и J2 с номерами на текущей копии, цели T1–T3 с номерами, новые имена T4 (номера нет, пока запись его не заведёт — README так и говорит), порядок засева, проверка `GET /api/sky` и оговорка про перезапуск.

## Порядок работ

Пакеты — задачи исполнителям (Sonnet); файлы пакетов, идущих одновременно, не пересекаются; в каждом тест пишется первым (стандарт §12). Правка `src/` — только через Edit и Write.

Тесты всех пакетов идут на одной копии `atlas_test`: **два пакета тесты одновременно не гоняют** (`TestDatabase`), даже если пишутся одновременно. Позиционные конструкторы записей и подставные реализации интерфейсов в тестах правит тот пакет, который меняет запись или интерфейс, — сборка тестов собирается после каждого пакета.

- **П0. Проверки до кода — сделаны 20 декабря** (чтение `atlas_test`): названия R–R5, S, T2, T3 и новых имён свободны; «Свет» — 5376, `wikipedia`; сверка находит знание только через строку имени (`atlas.name`/`draft.name`) — засев пишет `atlas.name`; знаний без описания с действующими связями нет (следов пробы в копии ноль — тест критерия 7 заводит след сам); знаний `origin = author` нет (T2 заводит засев); у каждой звезды с кандидатами в номерах 1–300 000 правило путей не пусто — решение 3 держится, а звезды «ссылки есть, правило пусто» не нашлось: происхождение `both` (критерий 6) проверяется модульно.
- **П1. Данные и долг миграций.** `GenerationPurpose.Links`, миграция `LinksPurpose` с отказом в `Down`, TD-58 (три `Down`, `MigrationDownTests`), TD-59, `ModelTests`, тест «ограничение допускает `links`»; `migrate` на `atlas_test`. Файлы: `Atlas.Domain/Codes/GenerationPurpose.cs`, `Persistence/Migrations/**`, `Migrating/MigrateCommand.cs`, `Atlas.Tests/Data/**`, `Atlas.Tests/Infrastructure/TestDatabase.cs`.
- **П2. Замок и ошибка** (пишется одновременно с П1). `CardMode`, `ICardLock`, `CardBoard.cs`, `CardMarksSnapshot` с `Settled` (и её позиционные конструкторы в тестах, `KnowledgeReaderTests.cs:215`), `ICardTurn`/`CardTurn`, `LinksInProgressException`, `ProblemCode`, `MessageKey`, `ProblemTable`, ресурсы, `CardLockSpy`. Тесты: `CardBoardProposingTests`, `CardMarksSettledTests`, `CardTurnTests` (дополнение), `CardProblemCodesTests`, `MessageResourcesTests`.
- **П3. Чтение и контракт** (после П1 и П2). `Way`, `KnowledgeView`, `WrittenWay`, `WrittenKnowledgeView`, `WrittenKnowledge` и их конструкторы в тестах, `ICardReader`/`CardReader`, `KnowledgeReader`, `openapi/v1.json`. Тесты: `ProposedWaysReadTests` (связи заводит SQL), `ConfirmedTests`, `KnowledgeReaderTests` (отметка; третья попытка — оба перехода), `ContractTests`, `DocumentationTests`.
- **П4. Предложить связи** (после П3). `ProposeLinks/Command.cs`, `Ai/Links*`, `LinkChoice`, `LinksFinish`, `ICardRows`/`CardRows`, `ICommitOutcome`/`CommitOutcome` и **`OutcomeSpy`**, `ApplicationSetup`, адрес, `.http`, `openapi/v1.json`, строка журнала `ClaudeCliGateway`. Тесты — раздел «Проверка», критерии 1–8.
- **П5. Карточка после связей** (после П4). `CardSource`, `ICardSourceReader`, `CardSourceReader`, `CardPrompt`, `WriteCard/Command.cs`, описания 409 в адресах карточки и «ещё» — и **`openapi/v1.json` создаётся заново** (`ContractTests` сравнивает файл в git с тем, что отдаёт сервис). Тесты: `CardAfterLinksTests`, `CardPromptTests`, `MoreAfterLinksTests`, 409 в обе стороны; прежние тесты карточки проходят без правок смысла.
- **П6а. Набор записанных ответов и засев** (пишется одновременно с П4–П5, после П1). `replay/links-*.json`, `card-slow-3.json`, `card-slow-4.json`, `links-stars.sql`, `README.md`, `tools/Seed-Replay.ps1`, `Deploy-Qa.ps1`. Кода сервиса и тестов нет.
- **П6б. Тесты набора** (после П4: нужен `LinksAnswerParser`). `LinksReplayFilesTests` (новый файл): каждый файл `links-*` читается, выбирается по своему ключу и разбирается; у `links-broken-then-ok` первый ответ не разбирается, второй разбирается. Затем засев `atlas_test` и прогон всего набора тестов.
- **П7. Завершение** (сессия бэкенда): миграция на рабочей базе (раздел «Данные»), копии и засев с проверкой `GET /api/sky`, реестр долга (TD-58, TD-59 закрыты; TD-38 — новый срок; TD-29 — строка про `linksWriting`; новый TD — см. «Долг»), истории B001 и B003 уже внесены при утверждении, `spec-reviewer`, передача тестировщику, наблюдение критерия 11.

## Проверка

Тесты — на `atlas_test` (статья 25), ИИ — `GateHooks.Answer` по назначению `links` или записанные ответы. Звезду «вне реестра», цели с нужным `origin`, следы пробы тест заводит сам и убирает. Фабрика — `CardFactory` с `DailyCap = 0`, где пишется карточка (фон ИИ не зовёт).

| К | Чем проверяется |
|---|---|
| 1 | `LinksTests`: 200, `card` пусто, пути с семейством, видом, утверждением; в базе одна `generation` `links`/`product-links-1`, по `link`, `claim` (`ai_created`), `reconciliation` на связь; `GET` после — те же пути (равенство с ответом `POST` с точностью до типа `to`). Ответ с одной годной связью — записана одна |
| 2 | `ConfirmedTests`: ответ с четырьмя целями — `wikipedia` → `true`, `author` → `true`, новое имя → `false`, знание `ai`, заведённое тестом заранее, → `false`; то же в `GET`; у путей по правилу и у связей карточки поле есть |
| 3 | `LinksRepeatTests`: второй `POST` — те же пути, `dry = false`, `CallsOf("links")` и число строк прежние; звезда со статьёй — пути по правилу, ИИ не вызван; звезда с карточкой — карточка, ИИ не вызван. «Согласие с `GET`»: для обеих звёзд `ways` ответа равны `ways` `GET` и не пусты |
| 4 | `LinksRaceTests`: ИИ остановлен в `AiBefore` — второй `POST …/links` 409 `links-in-progress`, `GET` — `linksWriting = true`, `cardWriting = false`; после — оба `false`; обращение одно; ни в одном ответе оба знака не истинны разом. Карточка остановлена — `POST …/links` 409 `card-in-progress`. Связи остановлены — `POST …/card` и `…/card/more` 409 `links-in-progress`. Модульно `CardBoardProposingTests`: таблица отказов, счётчик изменений на входе и выходе, ожидание за `Applying` |
| 5 | Модульно `LinksAnswerParserTests`, `LinkChoiceTests`: неизвестное семейство, пустые вид и утверждение, недопустимый статус → пусто; повтор; сама звезда; шесть → пять. Сценарно `LinksDropTests`: два названия одного знания — одна связь; название самой звезды отброшено; шестой цели нет в `link`, `reconciliation`, `knowledge`; ни одной годной — 502, `AtlasRowsAsync` прежнее. `LinksErrorTests`: часы за 190 с — 504, строк не прибавилось; 404 |
| 6 | Звезды «ссылки есть, правило пусто» в копии нет (П0), поэтому `both` — модульно: `LinksOriginTests` через `CardRows.AttachLinksAsync` с подставным `ICardSourceReader` — цель среди ссылок статьи → `both`, иначе `ai`. **Непрошеный `source: "list"`** у цели из ссылок статьи: `LinksAnswerParserTests` — `FromList` ложно; `LinksOriginTests` — записано `both`, не `article`. Сценарно (`LinksTests`): у всех записанных связей `origin = ai` |
| 7 | `LinksTraceTests`: след (связь с обращением не `links`) — `GET` отдаёт пути по правилу (пусто), не её; `POST` зовёт ИИ; та же цель и тот же вид — след снят (`retired_at`), новая связь записана; `GateHooks.Commit = FailBeforeCommit` — 500, след действующий, строк `links` нет |
| 8 | `LinksDryTests` на `ForceDryFactory` и `?dry=true`: 200, `dry = true`, у нового знания `to` пусто и `confirmed = false`; `AtlasRowsAsync` и `retired_at` следа прежние; во время прогона `linksWriting = true` |
| 9 | `CardAfterLinksTests`: после связей запрос карточки (перехват `GateHooks.Answer`) содержит блок «Proposed earlier» с названиями целей и версию `product-card-2`; после записи у предложенных `retired_at` заполнено, строки и утверждения на месте (`ai_created`), `ways` равны связям карточки. `MoreAfterLinksTests`: «ещё» называет цель снятой предложенной связи — она отброшена |
| 10 | `MigrationsTests`: `The_test_database_has_no_differences_from_the_migrations`; вставка обращения `links` проходит, `nonsense` — нет. На рабочей базе — шаги 4, 7, 8 раздела «Данные». `ContractTests` (четырнадцать адресов, `.http` спрашивает каждый), `DocumentationTests` (`summary`, параметры, 403/404/409/502/504, пример; `confirmed`, `linksWriting` обязательные), `MessageResourcesTests`, `ProblemBodyTests` (русские `title` и `detail` у `links-in-progress`) |
| 11 | Руками, сессия бэкенда или тестировщик: `product-test-ai` (5092), `POST …/links?dry=true` для звезды «вне реестра», затем вопрос и карточка того же знания. Время и **длина ответа в знаках** берутся из строки журнала сервиса `AI {Purpose}: … ms, exit …, {Chars} chars` (пробный прогон строку `generation` откатывает, а ответ адреса — проекция, по ним длину не узнать); три строки — в журнал прогона. Содержимое ответа в журнал не пишется. Тест `ClaudeCliGatewayTests`: строка несёт длину. Не условие приёмки |

Ещё: `MigrationDownTests` (TD-58), `DatabaseTests` (TD-59, прежний), `LinksReplayFilesTests`, `ArchitectureTests` и `MethodLengthTests` без новых исключений.

**Тесты по находкам слепой проверки** (номер — находка, раздел «История»):

| № | Тест |
|---|---|
| 1 | Критерий 6 выше: непрошеный `source: "list"` у цели из ссылок статьи → `both` |
| 2 | `LinksNewNameRaceTests` (образец — `NewNameRaceTests`, `CardNewNameTests`): две звезды предлагают одно и то же неизвестное имя одновременно, обе остановлены заслонкой перед транзакцией и отпущены вместе — в `atlas.knowledge` одна строка, обе связи ведут к ней. То же — предложение против карточки другой звезды |
| 3 | `LinksCommitTests` на `GateHooks.Commit`: `LoseConfirmation` → 200, пути в `GET`; `FailBeforeCommit` → 500, строк нет, след на месте, повтор зовёт ИИ; **`CommitLate`** (подтверждение потеряно, фиксация ещё идёт): пока исход не установлен, `GET` — `linksWriting = true`, второй `POST …/links` — 409 `links-in-progress`, `CallsOf("links")` равно одному; заслонка отпущена — первый запрос отвечает 200. Заслонка чтения исхода — существующая `BeforeOutcomeRead` через `OutcomeSpy` |
| 4 | `LinksDeadlineTests`: срок истекает в `GateHooks.BeforeCommit` (после `SaveChanges`, до отправки `COMMIT`) → 504 `ai-timeout`, `AtlasRowsAsync` прежнее, след на месте, `linksWriting` погас |
| 5 | `CardMarksSettledTests` (модульно) и `KnowledgeReaderTests` (подставные отметки, третья попытка): `Proposing` → `Writing` — в ответе только `cardWriting`; `Writing` → `Proposing` — только `linksWriting`; занято → свободно — прежний знак остаётся; свободно → занято — знак держателя |
| 6 | `Seed-Replay.ps1` проверяет себя (звёзды неба, строки имён); `GET /api/sky` на 5093 и 5091 после свежей копии — в журнал прогона тестировщика |
| 7 | Сборка тестов после каждого пакета; `ContractTests` после П5 |
| 8 | Критерий 11 выше: длина ответа из журнала |

## Риски и что не проверено

1. **Качество `product-links-1` не мерено:** доля целей, найденных в реестре (то есть пометок «подтверждена»), и доля годных связей неизвестны. Замер — наблюдение критерия 11 на десяти звёздах «вне реестра»; мало попаданий в реестр — правка текста новой версией `product-links-2`, без изменения спеки.
2. **`product-card-2`:** блок «предложено раньше» может склонить модель повторить все предложенные цели. Замер пробным прогоном это не покажет: откатанные связи запрос карточки не видит. Порядок замера (наблюдение, не условие): на `atlas_try` для звезды «вне реестра» — пробная карточка настоящим ИИ **до** связей (без блока текст запроса равен прежнему `product-card-1` — это и есть база сравнения); затем связи записываются на 5093 записанным ответом; затем пробная карточка настоящим ИИ той же звезды на экземпляре, который писать не может, поднятом на `atlas_try` (тестовый порт, §172). Сравнивается, сколько связей карточки повторяют предложенные цели.
3. **«Правило пусто» считается двумя запросами** (кандидаты запроса и пути читателя). Равенство подтверждено П0 на номерах 1–300 000 и держится тестом «согласие с `GET`»; если разойдутся, решение 3 меняется на метод `ICardSourceReader.HasRuleWaysAsync` с тем же SQL, что у читателя.
4. **Третий режим замка.** Запросы, вставшие в очередь за короткой записью проверки, идут по очереди, а не получают 409: связи, затем карточка того же знания — обе выполнятся. Для одного автора приемлемо; так уже ведут себя две карточки.
5. **Исключительный замок миграции** на `atlas.generation`: при работающем сервисе и долгом запросе миграция откажет через 5 с — поэтому 5090 останавливается.
6. **Засев набора** пишет на копии строки посещений: след на копиях получает семь давних шагов в начале. Тесты следа и неба на `atlas_test` после засева прогоняются целиком (П6б). Номера звёзд меняются при пересоздании `atlas_seed` — README велит искать по названию. Счётчик `answers` сбрасывается только перезапуском экземпляра.
7. **Гарантии — для одного экземпляра сервиса** (замок и `linksWriting` в памяти процесса) — к TD-29.
8. **Ещё один запрос на `GET` звезды без карточки** (действующие связи `links`) — по индексу действующих связей, миллисекунда.
9. **Небо:** `types.gen.ts` пересоздаётся из нового `openapi/v1.json` сессией неба; до этого её декодеры новые поля не читают, прежние ответы не ломаются. Имя операции `ProposeLinks` и имена полей — контракт для F002.

**Сверка с конституцией.** 10 — каждая связь несёт обращение и утверждение «создано ИИ»; `confirmed` — происхождение цели, не проверка. 11 — правило путей первое, ИИ — только при пустом правиле; сверка по правилу B001. 12 — вопросов автору нет. 13 — одна миграция по разделу 8 стандарта, строки не удаляются, `Down` отказывает; засев — только копии с отметкой. 14 — пишется слой автора, `confirmed` выводится из него. 15 — тексты из ресурсов, запросы по-английски. 22 — новых пакетов, служб и хранилищ нет. 24 — одно обращение на нажатие. 25 — тесты на копии. 27 — запрос и разбор написаны заново. Расхождений нет.

**Долг:** TD-58 и TD-59 закрываются этим планом. TD-38 остаётся (новый срок — в разделе «Данные»). TD-29 дополняется отметкой `linksWriting`. TD-60, TD-61 — как заведены. **Новый долг (вносит сессия бэкенда):** запись карточки и «ещё» при потерянном подтверждении фиксации решают по одному чтению строки (`CommitOutcome.cs:19-33`) и зовут `tx.CommitAsync(CancellationToken.None)` (`CardFinish.cs:80`) — то же окно, что закрыто здесь для связей (находки 3 и 4), в коде B003 остаётся; перевести на `GenerationWrittenAsync`-подобный исход и фиксацию под сроком — следующей версией B003.

## Отступления от спеки

**Отступлений в поведении нет.** Ниже — места, где спека молчит и план выбрал прочтение (выбор ассистента, отменяемо); спека не правилась.

1. **`linksWriting` в ответе записи.** Спека называет поле у `GET`; ответы `POST …/links`, `…/card`, `…/card/more` — «та же форма знания», поэтому поле есть и в `WrittenKnowledgeView`, всегда `false`.
2. **Потерянное подтверждение фиксации** спека не описывает: замок и `linksWriting` держатся, пока исход не установлен по статусу транзакции (ADR 0010, дополнение 3); записано — 200, нет — 500.
3. **«Ещё», пока предлагаются связи,** — 409 `links-in-progress` (спека называет только «Написать карточку»); следует из одного замка.
4. **Версия запроса карточки** — `product-card-2`; блока «предложено раньше» нет, когда список пуст.
5. **`confirmed` у пути к слитому знанию** считается по знанию, на которое указывает связь (как сейчас читаются название и вид).
6. **Данные для критерия 14 неба.** Знание `origin = author` продукт пока завести не умеет (в `src/` нет кода, пишущего это происхождение; в копии таких ноль), а знание «вне реестра» без посещения и маршрута в небо не попадает: звёзды, цели, имена и посещения заводит засев набора на копии. Спека B004 о данных копий не говорит.
7. **Оба знака работы разом** спека прямо не запрещает; план держит «не больше одного истинного» во всех ответах — по просьбе неба и по смыслу одного замка.

## История

| Версия | Дата | Что изменилось |
|---|---|---|
| 1 | 20.12.2026 | Первый план (архитектор, Fable). Набор записанных ответов и засев копий — по просьбе сессии неба (F002 1.2.1, критерий 14): звёзды R–R5 и S, цели T1–T4, `card-slow-3` |
| 2 | 20.12.2026 | **Слепая проверка GPT**, два прогона (А — `20261220-081959-plan.json`, Б — `20261220-082000-plan.json`): 8 находок, приняты все. (1, А и Б) непрошеный `source: "list"` — разбор связей ставит `FromList = false`; (2, А и Б) решения `LockNewAsync` применяются к выбранным связям, повторный отсев звезды и повтора; (3, А) потерянное подтверждение — исход по статусу транзакции, замок держится (ADR 0010, дополнение 3), тест `CommitLate`; (4, А) `tx.CommitAsync(ct)` — срок действует до отправки `COMMIT`; (5, А и Б) третья попытка чтения — `Settled`, не больше одного истинного знака; (6, А) звёзды набора в небе — засев посещений и самопроверка `Seed-Replay.ps1`; (7, А и Б) зависимости пакетов: `OutcomeSpy`, конструкторы в тестах, П6 разделён, `openapi/v1.json` заново в П5, тесты не идут одновременно; (8, А и Б) длина ответа — в строке журнала шлюза, замер `product-card-2` — на подготовленной копии. **Итоги П0** внесены (имена свободны, засев пишет `atlas.name`, «Свет» 5376, `both` — модульно). **Просьбы неба** (план F002, e4ca2c3): вторая медленная карточка J2 — `card-slow-4.json`; код 409 — в `type`; знаки взаимно исключают друг друга; звёзды достижимы на 5093 и 5091. Заведён долг: то же окно фиксации в записи карточки B003 |
