# План спеки B003 — карточка знания и второй проход проверки

- **Спека:** [`../B003-knowledge-card.ru.md`](../B003-knowledge-card.ru.md), версия 1.0 (утверждена, §151)
- **Дата:** 11 декабря 2026
- **Состояние:** черновик. Написал архитектор (Fable). **GPT не проверял.** Автора не ждёт (статья 18, §88)

План отвечает на вопрос «как». Поведение описано в спеке и здесь не повторяется. Решения автора помечены параграфом журнала (§148–150); всё остальное — выбор ассистента, автор может отменить любой пункт.

## Опора

- [ADR 0002](../../../adr/0002-mediator-and-cqrs.ru.md) (команды и запросы), [0003](../../../adr/0003-data-access-ef-core.ru.md) (EF Core, SQL в читателях), [0008](../../../adr/0008-backend-assemblies-and-style.ru.md) (сборки, папка на сценарий), [0009](../../../adr/0009-service-message-localisation.ru.md) (тексты из ресурсов), [0010](../../../adr/0010-idempotent-ai-commands.ru.md), пункт 7 (замок с ключом «знание», 409 со своим кодом).
- **Новое решение — [ADR 0011](../../../adr/0011-background-verification-worker.ru.md):** первая фоновая работа сервиса — одна служба хоста в процессе, очередь и состояния в памяти, правда в базе. Черновик, статус «предложено»; строку в реестр ADR вносит сессия бэкенда.
- [Стандарт кода сервиса](../../../code-design/backend.ru.md): §2–4 (срез, шаги конвейера), §6 (ошибки), §7–8 (транзакция вокруг записи, ИИ вне её), §9 (замки — не кеш), §11 (время через `TimeProvider`), §12 (тесты, заслонки). [Стандарт базы](../../../db-design/standards.ru.md): схема не меняется, раздел 8 не задействован.
- Конституция: статьи 10, 11, 12, 13, 14, 15, 22–25, 27. Сверка по статьям — в конце раздела «Риски».

### Что уже есть в коде и на что план опирается

| Образец | Где | Что берём |
|---|---|---|
| Команда с ИИ: ответ ИИ → сверка → одна транзакция | `Atlas.Application/Features/Questions/AskQuestion/Handler.cs:21-48`, `QuestionAnswering.cs:17-30` | Тот же порядок: ИИ вне транзакции, `BeginAsync` → замки имён → `SaveChangesAsync` → `ThrowIfCancellationRequested` → `CommitAsync(None)` |
| Замки новых имён (вид 4) | `QuestionAnswering.cs:33-79`, `NameLockKeys.cs` | Переиспользуем: логика выносится в общую службу фичи вопросов (ниже) |
| Срок 190 с и замок процесса | `Questions/Submissions/SubmissionBehavior.cs:38-52`, `QuestionDeadline.cs` | Тот же срок и тот же перевод в `AiTimeoutException`; замок — свой, по номеру знания |
| Замок с очередью на ключ | `Atlas.Api/Features/Travel/KeyedLocks.cs` | Образец счётчика ссылок; сам класс не переиспользуется (лежит в Api, ключ — строка, нет режима «пишется») |
| Чтение знания и карточки | `Atlas.Infrastructure/Readers/KnowledgeReader.cs:20-125` | Расширяем: новые поля, один снимок, отметки из памяти |
| Слова без скобок | `Atlas.Application/Features/Stars/CardText.cs:25` (регулярное выражение ссылки) | Расширяем до позиций упоминаний |
| Сверка названий | `Atlas.Infrastructure/Readers/NameReconciler.cs:17-68`, соседи — строка 23 | Добавляем начальных соседей (сама звезда) |
| Записанные ответы | `Atlas.Infrastructure/Ai/ReplayGateway.cs:21-63`, `Recorded.cs` | Расширяем: версия запроса, `answers`, номера связей |
| Пробный прогон | `DryRunBehavior.cs`, `DryRunInterceptor.cs:47-56`, `WriteTransaction.cs:45-51` | Без изменений: `CommitAsync` в прогоне ничего не делает |
| Служба хоста | `Atlas.Api/Platform/Network/StartupReport.cs:12-17` (не регистрируется при сборке описания) | То же условие регистрации для фоновой службы |
| Тесты гонок | `Atlas.Tests/Infrastructure/Gates/GatedFactory.cs`, `GateHooks.cs`, `ManualTimeProvider.cs` | Расширяем подставной ИИ: ответ по назначению и версии запроса |

## Главные решения

1. **Новая фича `Cards`** рядом со `Stars`: три сценария с адресами (`WriteCard`, `WriteMore`, `RequestVerification`) и два без адреса (`VerifyCard`, `RescanCards`) — их отправляет фоновая служба. `Stars` остаётся читающей; `Cards` берёт из неё только типы папки фичи (`KnowledgeView`, `CardView`, `CardText`), как разрешает стандарт (§2).
2. **Замок, состояния проверки и очередь — один объект-одиночка `CardBoard`** в `Atlas.Application` за тремя узкими интерфейсами, с одним внутренним замком и одним счётчиком изменений. Так `GET` получает согласованный срез отметок одним вызовом, а переходы «состояние поставлено → зафиксировано → в очереди → `cardWriting` снят» не расходятся между тремя словарями. Отказались: три отдельные службы (нет общей точки согласования); шаг конвейера, как `SubmissionBehavior` (шагу нужен номер знания после слияния, а команда его ещё не знает; порядок шагов конвейера не трогаем).
3. **Замок берёт служба `ICardTurn`, а не шаг конвейера:** оба обработчика («карточка» и «ещё») вызывают `turn.RunAsync(id, body, ct)` — слияние, срок 190 с, замок, тело под замком, снятие в `finally`.
4. **Ответ `POST` строит тот же читатель, что и `GET`, внутри пишущей транзакции** (общее соединение и транзакция двух контекстов EF Core): после `SaveChangesAsync`, до фиксации или отката. Один путь проекции для записи и пробного прогона — критерий 3 («тот же ответ даёт `GET`») держится построением. Отказались: собирать ответ из сущностей в памяти (второй путь проекции на 12 полей, расхождения с `GET`); читать после фиксации (в пробном прогоне читать нечего). Запасной ход, если проверка Ф0 не пройдёт, — сборка ответа из памяти с тестом равенства двух экземпляров.
5. **Проверка — команда `VerifyCard`**, которую фоновая служба отправляет посреднику в своей области служб (ADR 0011): сценарий UC-3 получает папку, журнал и те же правила, что остальные. Попытка пишется своей короткой записью до обращения к ИИ (§148–149, спека, асинхронный раздел, пункт 1).
6. **В `raw_output` пишет сама фича, а не шлюз:** для `card` и `verify` — принятый JSON-объект ответа модели (столбец `jsonb`, произвольный текст в него не ляжет). Режимы настоящего ИИ и записанных ответов дают одно и то же по построению. Оболочка команды `claude` и имя файла записанного ответа уходят в журнал сервиса.
7. **Миграций нет** — проверено по коду, раздел «Данные».

## Что меняется

Пути — от `src/`. «К» — критерии приёмки спеки.

### Atlas.Domain

| Где | Что | К |
|---|---|---|
| `Generation.cs` | `StartedAt` получает открытый `set`: строка попытки проверки ставит момент начала через `TimeProvider` (образец — `question.asked_at`, стандарт §11). Остальные строки значения не задают — работает `default now()` | 8, 9 |

### Atlas.Application — читающая сторона (`Features/Stars`)

| Где | Что | К |
|---|---|---|
| `KnowledgeView.cs` | + `CardWriting: bool`, `CardWritingP50Seconds: double`; запись перестаёт быть `sealed` (от неё наследует ответ записи) | 3, 5 |
| `WrittenKnowledgeView.cs` (новый) | `sealed record WrittenKnowledgeView : KnowledgeView` + `Dry: bool` — ответ `POST .../card` и `.../card/more`. Наследование здесь — форма контракта, а не повторное использование кода; пример `<example>` свой | 2 |
| `CardView.cs` | + `Check: CardCheck`, `Extended: bool`, `Corrections: IReadOnlyList<string>`, `Mentions: IReadOnlyList<Mention>` | 3, 7, 12, 13 |
| `CardCheck.cs` (новый) | `enum`: `Pending, Deferred, Done, Failed, None` (в JSON — `snake_case`, как остальные коды) | 3, 7–9 |
| `Mention.cs` (новый) | `record Mention(int Start, int Length, int? To)` | 13 |
| `Way.cs` | + `Claim: string?`, `Status: EpistemicStatus?`; `To` становится `int?` (в пробном прогоне — `null` у знания из откатанной транзакции) | 2 |
| `CardText.cs` | + `Read(body)` → слова без скобок и отрезки упоминаний `(Target, Start, Length)` в единицах UTF-16 слов; `ForDisplay` — через него. + `IsBalanced(body)`: каждая `[[` закрыта, вложенных и лишних скобок нет | 2, 13 |
| `ICardMarks.cs` (новый) | Срез отметок из памяти для читателя: `CardMarksSnapshot Read(int knowledgeId)` → `Version`, `Writing`, состояния по номеру версии описания, `Scanned` | 3, 5 |
| `ICardPace.cs` (новый) | `double? Seconds`, `Set(double)`, `Reset()` — медиана в памяти | 3 |
| `IKnowledgeReader.cs` | Без новых методов: `ReadAsync` сам делает согласованное чтение | 3 |
| `GetKnowledge/Handler.cs` | Не меняется | — |

### Atlas.Application — фича `Features/Cards` (новая)

| Где | Что | К |
|---|---|---|
| `WriteCard/Command.cs`, `Handler.cs` | `Command(int Id) : ICommand<WrittenKnowledgeView>`; шаги — «Написать карточку» ниже | 2–6, 10, 11 |
| `WriteMore/Command.cs`, `Handler.cs` | `Command(int Id) : ICommand<WrittenKnowledgeView>`; шаги — «Ещё» ниже | 12 |
| `RequestVerification/Command.cs`, `Handler.cs` | `Command(int Id) : ICommand<VerificationRequested>`; ответ — `enum { Queued, AlreadyVerified }` | 8 |
| `VerifyCard/Command.cs`, `Handler.cs` | `Command(int KnowledgeId) : ICommand<VerifyOutcome>`; адреса нет | 7–9 |
| `RescanCards/Command.cs`, `Handler.cs` | `Command : ICommand<int>` (сколько поставлено); адреса нет | 9 |
| `ICardTurn.cs`, `CardTurn.cs` | Слияние → срок → замок → тело; общее «карточки» и «ещё» | 5, 10, 12 |
| `Board/ICardLock.cs`, `ICheckBoard.cs`, `CardBoard.cs`, `CardHold.cs`, `QueuedCard.cs` | Одиночка: замок по знанию, состояния по версии описания, очередь по знанию, счётчик изменений; реализует ещё `Stars.ICardMarks` | 5, 7–9 |
| `ICardRows.cs`, `CardRows.cs` | Общее двух записей: строки связей, видов, утверждений, сверки, новых знаний; замки видов | 3, 6, 12 |
| `ICardSourceReader.cs`, `CardSource.cs`, `Candidate.cs` | Что нужно запросу к ИИ и записи: название, начало статьи, кандидаты, семейства, «цель среди ссылок статьи» | 2, 3 |
| `IWrittenKnowledgeReader.cs` | `ReadAsync(int id, ct)` — знание глазами пишущей транзакции | 2, 3 |
| `Ai/CardPrompt.cs`, `MorePrompt.cs`, `VerifyPrompt.cs` | Тексты запросов с версиями | 2, 7, 12 |
| `Ai/CardAnswer.cs`, `CardAnswerLink.cs`, `CardAnswerParser.cs`, `MoreAnswerParser.cs` | Разбор ответа карточки и «ещё» | 2, 10, 12 |
| `Ai/VerifyAnswer.cs`, `VerifyLinkChange.cs`, `VerifyAnswerParser.cs`, `VerifyFixes.cs`, `BadVerifyAnswerException.cs` | Разбор компактного ответа проверки и применение правок | 7, 8 |
| `MoreParagraph.cs` | `Fit(paragraph, maxLength)` — обрезка по предложению | 12 |
| `LinkKindLabel.cs`, `LinkKindLockKeys.cs` | Чистка формулировки; ключи замков вида (вид 5) | 3 |
| `VerificationOptions.cs`, `VerificationOptionsValidator.cs`, `IVerificationBudget.cs`, `VerificationBudget.cs` | `Atlas:Verification:DailyCap`; счёт попыток за сутки | 8, 9 |
| `VerifyScope.cs` | Охват: вся карточка или дописанное | 8, 12 |
| `CardDeadline.cs` | `Total = 190 с` (своя постоянная: срез вопросов не называем) | 10 |

### Atlas.Application — общее

| Где | Что | К |
|---|---|---|
| `Features/Questions/INameSettling.cs`, `NameSettling.cs` (новые) | Вынесено из `QuestionAnswering.LockNewNamesAsync` и `Attach` (второе повторение, стандарт §1, правило 3): `LockNewAsync(transaction, resolutions, ct)` — замки новых имён и повторный поиск; `Materialize(resolutions)` — одно новое знание на нормальную форму. `QuestionAnswering` зовёт её; поведение вопросов не меняется, держат `NewNameRaceTests` | 6 |
| `Features/Questions/INameReconciler.cs` | `ResolveAsync(names, neighbours, ct)`: начальные соседи — номера знаний, известные заранее (сама звезда). Прежняя перегрузка зовёт новую с пустым списком | 3 |
| `Common/Persistence/IAtlasDb.cs` | + `Descriptions`, `Links` (есть), `LinkKinds`, `LinkFamilies`, `Claims` — множества уже есть в `AtlasDbContext` | 3 |
| `Common/Errors/ProblemCode.cs` | + `CardInProgress`, `CardMissing`, `VerificationOff`, `VerificationCap` | 5, 8, 12 |
| `Common/Errors/` | + `CardInProgressException`, `CardMissingException`, `VerificationOffException`, `VerificationCapException` | 5, 8, 12 |
| `Common/Errors/MessageKey.cs` | Ключи `detail` новых кодов и случаев `ai-bad-answer` карточки (раздел «Ошибки») | 10 |
| `ApplicationSetup.cs` | Регистрация: `CardBoard` — одиночка под тремя интерфейсами; `ICardPace` — одиночка; `ICardTurn`, `ICardRows`, `IVerificationBudget`, `INameSettling` — на область; проверка `VerificationOptions` при старте | — |

Конвейер посредника не меняется: шагов не прибавляется, `PipelineTests` остаётся как есть.

### Atlas.Infrastructure

| Где | Что | К |
|---|---|---|
| `Readers/KnowledgeReader.cs` | Согласованное чтение (ниже); новые поля; чтение карточки уходит в `CardReader` | 3, 5, 7, 13 |
| `Readers/ICardReader.cs`, `CardReader.cs`, `CardSnapshot.cs` (новые) | Карточка одного знания по данному контексту: описание, версия, «написана сервисом», `extended`, исправления, упоминания, связи с новейшим утверждением | 3, 7, 12, 13 |
| `Readers/CardSourceReader.cs` (новый) | SQL: `draft.first_ways(id, 100)` с названиями; семейства; `draft.candidate` для происхождения | 2, 3 |
| `Readers/WrittenKnowledgeReader.cs` (новый) | Читающий контекст на соединении и транзакции пишущего (`UseNpgsql(connection)`, `Database.UseTransactionAsync`) → ядро `KnowledgeReader` | 2, 3 |
| `Readers/NameReconciler.cs` | Начальные соседи в `neighbours` (строка 23) | 3 |
| `Persistence/AtlasReadDbContext.cs` | + `Generations` (версия запроса и `raw_output` обращения) | 7, 9 |
| `Persistence/DataSetup.cs` | Регистрация новых читателей | — |
| `Ai/ReplayGateway.cs`, `Recorded.cs`, `RecordedAnswer.cs` (новый) | Поле `version`, последовательность `answers`, подстановка номеров связей, имя файла — в журнал (раздел «ИИ») | 3, 7, 8 |

### Atlas.Api

| Где | Что | К |
|---|---|---|
| `Features/Cards/WriteCard/Endpoint.cs` | `POST /api/knowledge/{id:int}/card` | 2–6, 14 |
| `Features/Cards/WriteMore/Endpoint.cs` | `POST /api/knowledge/{id:int}/card/more` | 12, 14 |
| `Features/Cards/RequestVerification/Endpoint.cs` | `POST /api/knowledge/{id:int}/card/verification` | 8, 14 |
| `Platform/Background/VerificationWorker.cs`, `BackgroundSetup.cs` (новые) | Фоновая служба (ADR 0011) и её регистрация | 7–9 |
| `Platform/Errors/ProblemTable.cs` | Четыре строки `Of(ProblemCode)` | 5, 8, 12 |
| `Platform/Localization/Messages.resx`, `MessageKeys.cs` | `title` новых кодов; `detail` — ключи из `MessageKey` | 10 |
| `Platform/Setup.cs` | Привязка `Atlas:Verification`; `AddAtlasBackground(serves)` | 9 |
| `appsettings.json` | `"Verification": { "DailyCap": 20 }` | 9 |
| `Atlas.Api.http`, `openapi/v1.json` | Три адреса, новые поля | 14 |

## Данные

**Миграций нет. Схема `atlas` не меняется, копия слоя автора и репетиция на копии не нужны.** Проверено по коду конфигураций и исходной миграции `20261209000001_Baseline.cs`:

| Что нужно спеке | Что есть в схеме | Вывод |
|---|---|---|
| `generation.purpose` = `card`, `verify` | `ck_generation_purpose`: `purpose IN ('card', 'verify', 'route')` (Baseline, строка 119) | хватает |
| Попытка проверки без ответа | `generation.duration_ms`, `raw_output`, `prompt_version` допускают `null`; `started_at` — `default now()`, значение можно задать | хватает; `model` — `not null`, см. ниже |
| Одна действующая версия описания | Уникальный частичный индекс `ix_description_knowledge_id` по `knowledge_id` с условием `is_current` (`DescriptionConfiguration.cs`) | хватает; порядок записи — ниже |
| Ступень `ai_verified` | `ck_description_verification`, `ck_claim_verification` | хватает |
| Связь, снятая проверкой | `link.retired_at`; уникальный индекс `(from_id, to_id, kind_id)` только среди действующих (`LinkConfiguration.cs`) | хватает |
| Утверждение связи со статусом | `claim.link_id`, `epistemic_status` (допускает `null`), `ck_claim_one_subject` | хватает |
| Вид связи из словаря | `link_kind`, уникальный ключ `ak_link_kind_family_id_label` — **с учётом регистра** | хватает: без учёта регистра сравнивает сервис под замком (ниже) |
| Сверка описания и связей | `reconciliation.context IN ('description', 'link', 'route')` | хватает |
| Исправления проверки | `generation.raw_output jsonb` | хватает (спека, уточнение 8) |

Следствия для кода, которые из этого вытекают:

- **`raw_output` — `jsonb`.** «Текст модели» кладётся как JSON-объект, который принял разбор (от первой `{` до последней `}`); ограждения кода и слова вокруг в базу не попадают. `jsonb` не хранит порядок ключей и пробелы — для чтения `corrections` это не важно.
- **`generation.model` — `not null`.** Строка попытки проверки пишется до ответа, модель ещё неизвестна: в неё кладётся пустая строка, после ответа — имя модели. У неудачной попытки остаётся пустая. В долг (ниже).
- **Смена действующей версии** (проверка, «ещё») — два `SaveChangesAsync` в одной транзакции `IWriteTransactions.BeginAsync()`: сначала прежняя строка `is_current = false`, затем вставка новой. Порядок команд одного `SaveChanges` у EF Core для частичного уникального индекса не обещан.
- **Строки, которые сервис меняет на месте:** `description.is_current`, `claim.verification`, `link.retired_at`, а у строки попытки проверки — `model`, `duration_ms`, `raw_output`. Ничего не удаляется (статья 13).
- **Карточки пробы** (10 описаний) сервис сам не трогает (§150). Признак «написана сервисом» — `generation.prompt_version` действующего описания начинается с `product-`. Что у строк пробы версия другая, **не проверено** (к базе архитектор не обращался) — первая задача плана, чтением `atlas_test`.

## Адреса и договорённости

Контракт — в спеке, раздел «Изменение синхронного поведения». Здесь — только то, что спека оставила плану.

| Адрес | Операция | Ответы | Заметки |
|---|---|---|---|
| `POST /api/knowledge/{id:int}/card` | `WriteCard` | 200 `WrittenKnowledgeView`; 403, 404, 409, 502, 504 | `bool? dry`; маркер — `ApplicationStopping` (§60), как у вопроса (`AskQuestion/Endpoint.cs:57`) |
| `POST /api/knowledge/{id:int}/card/more` | `WriteMore` | 200 `WrittenKnowledgeView`; 403, 404, 409, 502, 504 | то же |
| `POST /api/knowledge/{id:int}/card/verification` | `RequestVerification` | 202 и 200 без тела; 403, 404, 409 | `bool? dry`: `mode.Request(dry)`, обработчик отвечает `verification-off`, если запрос пробный или экземпляр не пишет; маркер запроса |
| `GET /api/knowledge/{id:int}` | `GetKnowledge` | как было, плюс поля | — |

- `WrittenKnowledgeView` — все поля знания и `dry`. В ответе записи `cardWriting` всегда `false` (читатель видит взятый замок, обработчик ставит `false`).
- `Way.to` и `Mention.to` в описании становятся допускающими `null` — это меняет тип существующего поля `ways[].to`; небо пересобирает типы (F002).
- `cardWritingP50Seconds` — секунды с одним знаком после запятой.
- «Повторить проверку», порядок проверок: экземпляр или запрос не пишет → 409 `verification-off`; знания нет → 404 `not-found`; действующего описания нет → 404 `card-missing`; `ai_verified` → 200; знание в очереди или проверяется → 202; места в пределе нет → 409 `verification-cap`; иначе состояние `pending`, в очередь, 202.

### Ошибки и ресурсы

| `ProblemCode` | Статус | `type` | `title` | `detail` (ключ) |
|---|---|---|---|---|
| `CardInProgress` | 409 | `card-in-progress` | «Карточка ещё пишется» | `card-in-progress.detail` — «Карточка этого знания ещё пишется.» |
| `CardMissing` | 404 | `card-missing` | «Не найдено» | `card-missing.detail` — «У этого знания ещё нет карточки.» |
| `VerificationOff` | 409 | `verification-off` | «Проверка выключена» | `verification-off.detail` — «На этом экземпляре проверка карточек выключена.» |
| `VerificationCap` | 409 | `verification-cap` | «Предел проверок» | `verification-cap.detail` — «Дневной предел проверок исчерпан, попросите завтра.» |

Новые случаи `ai-bad-answer.detail.*` (уходят клиенту в `detail` 502): `card-no-description` («ИИ не написал описание.»), `card-brackets` («В описании не закрыты скобки упоминаний.»), `card-no-links` («В ответе ИИ нет ни одной годной связи.»), `more-no-paragraph` («ИИ не написал продолжение.»), `more-too-long` («Продолжение длиннее самой карточки.»). Формулировки — выбор ассистента. Ошибки разбора ответа **проверки** клиенту не уходят: это `BadVerifyAnswerException` с английским текстом для журнала, ключей в ресурсах у них нет.

`ai-unavailable` остаётся **502**, как в коде и в B001 (`ProblemTable.cs:52`); «503» в UC-1 спеки — см. «Отступления».

## Как устроено

### Память сервиса: `CardBoard`

Одиночка `Atlas.Application/Features/Cards/Board/CardBoard.cs`. Не кеш (стандарт §9): ничего не хранит дольше процесса, правда — в базе. Гарантии — для одного экземпляра сервиса (как ADR 0010, дополнение 1, пункт 6).

Состояние под одним `lock`:

- `writing: Dictionary<int знание, Entry>` — `SemaphoreSlim(1,1)`, счётчик держателей (как `KeyedLocks.cs:52-58`), режим держателя: `None`, `Writing` (видимая запись), `DryWriting` (пробная), `Applying` (запись проверки);
- `checks: Dictionary<int версия описания, (int знание, CardCheck состояние)>` — только `Pending`, `Deferred`, `Failed`;
- `queue: LinkedList<int знание>` и `queued: HashSet<int>` — в очереди знание одно; `inFlight: int?` — что проверяется сейчас;
- `version: long` — растёт при любом изменении `writing` (вход и выход видимой записи) и `checks`;
- `scanned: bool` — первый обход при запуске завершён;
- `signal: SemaphoreSlim` — будит фоновую службу.

Интерфейсы:

```csharp
// Features/Cards/Board/ICardLock.cs
internal interface ICardLock
{
    // A command of the author: 409 at once when a write is in progress; waits only behind the short write of a check.
    Task<CardHold> EnterWritingAsync(int knowledgeId, bool visible, CancellationToken ct);   // throws CardInProgressException
    // The write of a check: waits for a card or a "more" being written.
    Task<CardHold> EnterApplyingAsync(int knowledgeId, CancellationToken ct);
}

// Features/Cards/Board/ICheckBoard.cs
internal interface ICheckBoard
{
    void Plan(int knowledgeId, int descriptionId, CardCheck state);   // before the commit
    void Withdraw(int descriptionId);                                 // the commit failed
    void Confirm(int knowledgeId, int descriptionId);                 // after the commit: Pending goes to the queue, older versions are forgotten
    bool Request(int knowledgeId, int descriptionId);                 // manual: false when already queued or in flight
    void Queue(IReadOnlyList<QueuedCard> newestFirst, IReadOnlyList<QueuedCard> deferred);   // a rescan; sets Scanned
    Task<int?> TakeAsync(TimeSpan wait, TimeProvider time, CancellationToken ct);   // null when the wait ran out
    void Settle(int descriptionId, CardCheck? state);                 // Failed, Deferred, or null: forget (done or obsolete)
    void Release(int knowledgeId);                                    // nothing is in flight any more
    int Waiting { get; }                                              // queued, not yet started
}
```

Правила замка:

- `EnterWritingAsync`: под `lock` — режим `Writing` или `DryWriting` → `CardInProgressException` сразу (409, спека, уточнение 2); иначе счётчик +1 и ожидание семафора (в этот момент его может держать только `Applying` — миллисекунды). Получив семафор, вошедший под `lock` ставит свой режим. Если за записью проверки ждали двое, второй получает семафор только после выхода первого, и его обработчик под замком находит записанную карточку — это и есть «запрос, ждавший замка, получает 200» (критерий 2). Запрос, пришедший, когда режим уже `Writing`, не ждёт: 409.
- `visible = false` (пробный прогон) — режим `DryWriting`: 409 для второго запроса есть, а `cardWriting` у `GET` — нет и `version` не растёт (спека, «Пробный прогон»).
- `EnterApplyingAsync` ждёт семафор без отказа, под маркером остановки; режим `Applying` на `cardWriting` не влияет.
- `CardHold.Dispose()` — режим `None`, семафор отпущен, запись без держателей удалена.

### Согласованное чтение (`KnowledgeReader.ReadAsync`)

Спека, «Чтение согласовано». До трёх попыток:

1. слияние → номер знания (как сейчас, `KnowledgeReader.cs:23-33`; вне снимка: слияние не меняется записью карточки);
2. `before = marks.Read(id)`;
3. `await using` транзакция читающего контекста `BeginTransactionAsync(IsolationLevel.RepeatableRead, ct)`; всё чтение знания и карточки — в ней (`ReadCoreAsync`), затем `CommitAsync`;
4. `after = marks.Read(id)`; `after.Version == before.Version` или попытка третья → ответ собирается из снимка базы и отметок `after`; иначе — заново.

Счётчик один на весь сервис: у одного автора он меняется несколько раз за минуту, ложные повторы не стоят ничего.

Сборка `check` (чистая функция `CardCheckRule.Of(снимок карточки, отметки, пишет ли экземпляр)` в `Features/Stars`):

| Условие, по порядку | `check` |
|---|---|
| `verification = ai_verified` | `done` |
| в отметках есть состояние этой версии описания | оно (`pending`, `deferred`, `failed`) |
| экземпляр не пишет (`Atlas:ForceDry`) или описание написано не сервисом | `none` |
| описание сервиса, первый обход ещё не завершён (`Scanned = false`) | `pending` |
| иначе | `deferred` — карточку подберёт обход следующего дня |

Четвёртая строка закрывает секунду между запуском и концом первого обхода: без неё небо получило бы `deferred` и перестало бы опрашивать.

`CardReader.ReadAsync(db, id)` (всё в том же снимке):

- действующее описание: `Id`, `Body`, `Verification` и его обращение — `prompt_version`, `purpose`, `raw_output`;
- `extended` — у знания есть описание, чьё обращение имеет `prompt_version` с началом `product-card-more-`;
- `corrections` — если обращение действующего описания — `verify`: массив строк `corrections` из `raw_output` (разбор `JsonDocument`, не строки отбрасываются); иначе пусто;
- `mentions` — `CardText.Read(body)` даёт отрезки; строки `atlas.reconciliation` обращения действующего описания с `context = 'description'` дают знание по `said` (сравнение точное, после обрезки краёв), слитое знание заменяется тем, в которое влито; отрезок без строки или без знания в список не входит;
- связи: как сейчас (`KnowledgeReader.cs:113-124`), плюс новейшее утверждение связи (наибольший `claim.id`) — `Claim`, `Status`. Один запрос на связи, один на утверждения по списку номеров; запросов в цикле нет.

`cardWritingP50Seconds`: `pace.Seconds`, а если пусто — один запрос (последние 50 строк `generation` с `purpose = 'card'`, `prompt_version LIKE 'product-card-%'`, `duration_ms IS NOT NULL`, по убыванию `id`; медиана считается в коде; меньше пяти — 8) и `pace.Set`. Обработчики записи после фиксации зовут `pace.Reset()` — следующий `GET` пересчитает. Откатанные пробные строки в счёт не попадают.

### Написать карточку (`WriteCard.Handler`)

`turn.RunAsync(command.Id, WriteAsync, ct)`; `CardTurn.RunAsync`:

1. слияние через пишущий вход (`IAtlasDb.Knowledge`, до 8 шагов) → номер или `NotFoundException(MessageKey.KnowledgeMissing)`;
2. срок: `CancellationTokenSource(CardDeadline.Total, time)`, связанный с маркером остановки; истёк — `AiTimeoutException` (образец — `SubmissionBehavior.cs:40-52`);
3. `await using CardHold hold = await locks.EnterWritingAsync(id, visible: !mode.IsDry, ct)`;
4. тело; замок снимается последним.

`WriteAsync(id, ct)` под замком:

1. **Карточка уже есть** — свежее чтение основной базы: `db.Descriptions.AnyAsync(d => d.KnowledgeId == id && d.IsCurrent)` → ответ `reader.ReadAsync(id)` с `Dry = false`, `CardWriting = false`. ИИ не вызывается.
2. `CardSource source = await sources.ReadAsync(id, ct)`: название, начало статьи (`draft.article.lead`), до 100 кандидатов — `draft.first_ways(id, 100)` в порядке `score DESC, to_id` с названиями (проба 018: 2–10 мс), строки `atlas.link_family`.
3. `AiReply reply = await ai.AskAsync(CardPrompt.For(source), ct)` — вне транзакции.
4. `CardAnswer answer = CardAnswerParser.Parse(reply.Text, source.Families)` — пункт 5 спеки, шаги (1)–(2).
5. Сверка одним вызовом: `reconciler.ResolveAsync([..цели связей, ..упоминания описания], neighbours: [id], ct)`. Сосед — сама звезда; остальные знания карточки становятся соседями друг другу внутри вызова (`NameReconciler.cs:49-52`).
6. Отбор связей — шаги (4)–(5) спеки: цель совпала со звездой — прочь; повтор цели (по номеру знания, у нового — по нормальной форме) — остаётся первая; первые шесть. Пусто — `AiBadAnswerException(card-no-links)`. Каждая отброшенная — `LogWarning` с причиной.
7. `await using IWriteTransaction tx = await transactions.BeginAsync(ct)`; `names.LockNewAsync(tx, resolutions, ct)` (вид 4); `rows.LockKindsAsync(tx, связи, ct)` (вид 5). Порядок видов всегда 4 → 5, ключи внутри вида — по возрастанию одним `LockAllAsync`: круга ожидания нет.
8. `rows.Attach(...)` — строки: `Generation` (`Card`, `product-card-1`, `KnowledgeId = id`, длительность, `RawOutput = answer.Json`), `Description` (текст ИИ со скобками, `AiCreated`, действующее), на связь — `Link`, `Claim` (`AiCreated`), `Reconciliation` (`Link`); на упоминание — `Reconciliation` (`Description`); новые знания и имена — `names.Materialize`.
9. `await db.SaveChangesAsync(ct)`.
10. Не пробный прогон: `CardCheck state = await budget.HasRoomAsync(ct) ? Pending : Deferred; board.Plan(id, description.Id, state)`.
11. `WrittenKnowledgeView view = await written.ReadAsync(id, ct)` — читатель на пишущей транзакции; `CardWriting = false`; в пробном прогоне — `Dry = true`, `check = none` (состояния нет), номера знаний, заведённых этой транзакцией, заменены на `null` в `ways`, `card.links`, `card.mentions` (чистая функция `WithoutNumbers(view, созданные)`).
12. `ct.ThrowIfCancellationRequested(); await tx.CommitAsync(CancellationToken.None)`. Исключение фиксации, кроме `CommitOutcomeUnknownException`, → `board.Withdraw(description.Id)` и дальше. `CommitOutcomeUnknownException` → состояние остаётся, `board.Confirm` всё равно вызывается, исключение идёт дальше (500): фоновая служба сама увидит, есть ли такая версия, и снимет состояние, если нет; повтор `POST` отдаст записанную карточку.
13. Не пробный прогон: `board.Confirm(id, description.Id)` (в очередь, если `Pending`), `pace.Reset()`. Затем `hold` снимается — только теперь `cardWriting = false` (спека, шаг 11).

**Правила строк (`CardRows`):**

- **Происхождение:** `sources.ArticleLinksAsync(id, номера целей)` — какие цели есть в `draft.candidate` звезды (все, а не первые сто). Есть: `Article`, если ИИ написал `list`, иначе `Both`. Нет: `Ai`. Новое знание — всегда `Ai`.
- **Вид связи:** `LinkKindLabel.Clean` (края, повторные пробелы). Ключ замка — `LinkKindLockKeys.Of(familyId, label)`: первые четыре байта SHA-256 от `"{familyId}:{label.ToLowerInvariant()}"`, вид замка **5** (в `IWriteTransaction` дописать в описание видов). Под замками одним запросом читаются виды нужных семейств и сравниваются в коде `OrdinalIgnoreCase` — не `lower()` в базе, чтобы не зависеть от её правил сортировки. Нет такого — новая строка с формулировкой как написал ИИ (очищенной).
- **Связь к цели, у которой уже есть действующая связь от звезды** (следы пробы у знания без описания), не пишется — иначе сорвётся уникальный индекс; предупреждение в журнал.
- **Строки сверки и новые знания** заводятся для связей, прошедших отбор, и для всех упоминаний описания. Название отброшенной связи в базу не попадает: знание-сирота от связи, которой нет, слою автора не нужно (статья 14). См. «Отступления», пункт 5.

### «Ещё» (`WriteMore.Handler`)

Тот же `turn.RunAsync`; под замком:

1. Действующее описание (`Id`, `Body`, `Verification`) — нет → `CardMissingException`.
2. «Ещё» уже было (запрос как у `extended`, но через пишущий вход) → `reader.ReadAsync(id)`, `Dry = false`.
3. Источник — как у карточки, плюс цели всех связей звезды (действующих и снятых) — их кандидаты из списка убираются, названия действующих идут в запрос как «не повторять».
4. ИИ: `MorePrompt.For(...)`, назначение `card`, версия `product-card-more-1`.
5. `MoreAnswerParser.Parse` → абзац и до двух связей; абзац пуст → `more-no-paragraph`. `MoreParagraph.Fit(абзац, CardText.ForDisplay(прежний текст).Length)`: длина считается по словам без скобок; длиннее — обрезка по концу последнего предложения, которое помещается (конец — `.`, `!`, `?`, `…` перед пробелом или концом; результат обязан пройти `CardText.IsBalanced`, иначе берётся предложение раньше); не поместилось и первое → `more-too-long`. Сверяется уже обрезанный абзац.
6. Сверка: цели новых связей и упоминания нового абзаца, соседи — звезда и цели действующих связей.
7. Отбор связей: цель — сама звезда, повтор, цель с любой связью от звезды — прочь; не больше двух; действующих всего — не больше восьми. Ноль — допустимо.
8. Транзакция: замки имён и видов → прежнее описание `IsCurrent = false`, `SaveChangesAsync` → новая строка: `Body = прежний + "\n\n" + абзац`, `AiCreated`, обращение `Card`/`product-card-more-1`; связи, утверждения, сверка нового — как у карточки; **перенос упоминаний:** строки сверки прежней версии с `context = 'description'` копируются на новое обращение (`said`, `outcome`, `knowledge_id`) без новой сверки; название, которое есть и там, и в новом абзаце, — одна строка, перенесённая. `SaveChangesAsync`.
9. Состояние, ответ, фиксация, очередь — шаги 10–13 карточки.

### Второй проход

**Фоновая служба** `Atlas.Api/Platform/Background/VerificationWorker.cs` (`BackgroundService`, ADR 0011) — точка входа, как адрес: логики в ней нет.

```
ExecuteAsync(stopping):
  экземпляр не пишет (Atlas:ForceDry) → выход: очереди нет
  Send(RescanCards) с повтором раз в 30 с, пока база недоступна
  день = местная дата по TimeProvider
  цикл до остановки:
    знание = await board.TakeAsync(до местной полуночи, time, stopping)
    местная дата сменилась → Send(RescanCards); день = новая дата; continue
    знание есть → Send(VerifyCard(знание)) в новой области служб; finally board.Release(знание)
    любое исключение, кроме отмены по остановке → LogError, цикл продолжается
```

Регистрируется только у обслуживающего процесса: не в режиме `migrate` и не при сборке описания (`BuildMode.IsDescriptionBuild`, как `StartupReport.cs:17`). `catch` в цикле — единственный обработчик ошибок фона (в запросе эту роль играет `AtlasExceptionHandler`); ошибка пишется в журнал целиком и не глотается молча.

**`RescanCards.Handler`** (запуск и смена дня; спека, асинхронный раздел, пункт 1): через пишущий вход — действующие описания `AiCreated`, чьё обращение имеет `prompt_version` с началом `product-`, по убыванию `id`. `room = budget.RoomAsync()`: первые `room` — `Pending` и в очередь, остальные — `Deferred`. `board.Queue(...)` заменяет прежние `Failed` и `Deferred` этих версий и ставит `Scanned`. Карточки пробы не попадают (их версия запроса не `product-…`); знания без карточки не попадают по построению.

**`VerificationBudget`:** `RoomAsync` = `DailyCap` − (строки `generation` с `purpose = 'verify'`, `prompt_version LIKE 'product-verify-%'`, `started_at` в местных сутках `[полночь; полночь + 1 день)` по `time.GetLocalNow()`) − `board.Waiting`. `HasRoomAsync` = `RoomAsync > 0`. Очередь входит в счёт, чтобы принятая просьба (202) не упёрлась в предел позже (спека: «принятых и потерянных ручных просьб не бывает»). Момент начала строке попытки ставит сервис тем же `TimeProvider`, которым считаются сутки, — одни часы на счёт и на границу дня (в тестах часы подменяются).

**`VerifyCard.Handler(knowledgeId)`:**

1. Действующее описание — нет или уже `AiVerified` → `board.Settle(версия, null)`, выход. `V` — номер версии.
2. Жёсткая проверка предела: попыток за сутки ≥ `DailyCap` → `board.Settle(V, Deferred)`, выход (страховка; обычно предел учтён при постановке).
3. **Попытка:** `Generation { Purpose = Verify, PromptVersion = "product-verify-1", KnowledgeId, Model = "", StartedAt = сейчас с точностью до микросекунды }`, `SaveChangesAsync` — своя короткая запись, до ИИ.
4. Вход проверки: название, начало статьи, текст описания со скобками, действующие связи (номер, цель, семейство, вид, новейшее утверждение, статус, ступень утверждения). **Охват** (`VerifyScope.Of`): «дописанное», если обращение действующего описания — `product-card-more-…`, предыдущая версия (наибольший `id` меньше `V`) — `AiVerified`, и текст начинается с её текста и `"\n\n"`; иначе «вся карточка».
5. `ai.AskAsync(VerifyPrompt.For(...), ct)`. `AiTimeoutException`, `AiUnavailableException` → `board.Settle(V, Failed)`, `LogWarning`, выход: строка попытки остаётся без ответа. Отмена по остановке сервиса идёт дальше: строка попытки остаётся — счёт не теряется (критерий 9).
6. `VerifyAnswerParser.Parse(reply.Text, номера переданных связей)` и `VerifyFixes.Apply(проверявшийся текст, fixes)`; `BadVerifyAnswerException` → как пункт 5.
7. `await using CardHold hold = await locks.EnterApplyingAsync(knowledgeId, ct)` — ждёт, если пишется «ещё».
8. Под замком свежее чтение: действующая версия — не `V` → результат отброшен (`LogInformation`), `board.Settle(V, null)`, выход; новая версия уже стоит в очереди со своим состоянием (её поставил `Confirm` «ещё»).
9. Сверка упоминаний нового текста: названия, размеченные в версии `V`, берут её строки сверки; новые — `reconciler.ResolveAsync(новые, neighbours: [звезда, ..цели связей], ct)`; у карточки пробы, где строк сверки нет, все названия — «новые».
10. Транзакция: `names.LockNewAsync` → версия `V`: `IsCurrent = false`, `SaveChangesAsync` → новое описание (текст после правок, `AiVerified`, обращение — строка попытки); строка попытки: `Model`, `DurationMs`, `RawOutput = answer.Json`; связь не из `links` — новейшему утверждению `Verification = AiVerified`; `fix` — новое утверждение `AiVerified` (статус из ответа, а без него — прежний); `drop` — `RetiredAt = сейчас`; строки сверки новой версии (перенесённые и новые), новые знания. `SaveChangesAsync`, `CommitAsync(None)`.
11. `board.Settle(V, null)`: `done` читается из базы. Исключение записи → `board.Settle(V, Failed)`, транзакция откатана, от попытки осталась только её строка без ответа.

**Разбор ответа проверки** (`VerifyAnswerParser`, чистый): объект от первой `{` до последней `}`; `fixes` — массив `{find, replace}`, `find` непустой; `links` — массив `{id, action, claim?, status?}`, `action` — `fix` или `drop`, у `fix` `claim` непустой, недопустимый `status` — пусто; `id` — из переданных и не повторяется; `corrections` — массив строк (пустые отбрасываются, не больше 20, каждая до 300 знаков). Отсутствующий массив — пустой. Любое другое нарушение — `BadVerifyAnswerException`.

**Применение правок** (`VerifyFixes.Apply(text, fixes)`, чистое): для каждого `find` — все вхождения в исходном тексте (`Ordinal`); не одно → отказ; отрезки сортируются по началу; пересекаются → отказ; замены делаются по исходным местам справа налево (так позиции не плывут); итог пуст после обрезки краёв или не проходит `CardText.IsBalanced` → отказ. При охвате «дописанное» правки ищутся и применяются только в новом абзаце, итог — прежний текст, `"\n\n"`, исправленный абзац.

**Перезапуск:** очередь и состояния собираются заново первым `RescanCards`; `failed` становится `pending` или `deferred`; принятая и не начатая ручная просьба о карточке пробы теряется (спека, пункт 1).

### `RequestVerification.Handler`

Порядок — в разделе «Адреса». Чтение — пишущий вход (от него зависит решение). Места в пределе — `budget.HasRoomAsync`. Постановка: `board.Plan(id, V, Pending)` и `board.Request(id, V)`; `false` (уже в очереди или проверяется) — тоже 202.

## ИИ

Три запроса, тексты — по-английски, содержимое ответа — по-русски (статья 15). Написаны заново (статья 27). Общее начало системной части:

```
You write for Atlas of Knowledge, a personal tool for exploring human knowledge. The reader is curious and reads for pleasure,
not to study. All content you write is in Russian. Be careful with facts: dates, numbers, names, authorship and quotations must
be right; when you are not sure of a detail, leave it out.
Reply with exactly one JSON object and nothing else: no code fences, no words around it.
```

Данные (название, начало статьи, кандидаты, текст карточки) идут в пользовательской части между метками `<<<` и `>>>` и названы данными, а не указаниями — как вопрос в `RoutePrompt.cs:28-32`.

| Запрос | `Purpose` | `PromptVersion` | `ReplayKey` | Форма ответа |
|---|---|---|---|---|
| `CardPrompt` | `card` | `product-card-1` | название знания | `{"description": "...", "links": [{"to", "family", "kind", "claim", "status", "source"}]}` |
| `MorePrompt` | `card` | `product-card-more-1` | название знания | `{"paragraph": "...", "links": [...]}` |
| `VerifyPrompt` | `verify` | `product-verify-1` | название знания | `{"fixes": [{"find", "replace"}], "links": [{"id", "action", "claim", "status"}], "corrections": ["..."]}` |

**`CardPrompt`**, пользовательская часть — требования к ответу:

```
- description: one paragraph of 3-6 Russian sentences that says what this is and why it is interesting. Every knowledge you
  name in it is written as [[Article title|the words as they stand in the sentence]], or [[Article title]] when the words are
  the title itself. Mark every knowledge you name; use no other markup and no line breaks.
- links: 4 to 6 ways onward from this knowledge, the ones a curious reader would most like to follow.
  to: the title of the Russian Wikipedia article, nominative case; copy it from the candidates when it is one of them.
  family: one of the codes listed below.
  kind: 2-5 Russian words in lower case that say how the two are linked, read from this knowledge to the other.
  claim: one Russian sentence that states what links the two.
  status: established, theory, hypothesis or interpretation - how firm the claim is.
  source: "list" when you took `to` from the candidates, "own" when it is not among them.
  At most two "own" links when candidates are given; with no candidates every link is "own".
  One link per target; never link the knowledge to itself.
```

Семейства перечисляются из `atlas.link_family` (код и русская подпись) — строки таблицы, а не постоянные кода.

**`MorePrompt`:** даются название, начало статьи, действующее описание (в разметке), названия целей действующих связей («already linked, do not repeat») и оставшиеся кандидаты. Требования: `paragraph` — один абзац продолжения, не повторяющий сказанное, не длиннее описания выше, в той же разметке; `links` — от 0 до 2 новых связей в той же форме, не к уже связанным.

**`VerifyPrompt`:** даются название, начало статьи, текст описания в разметке, связи строками `[link 123] target | family | kind | claim | status`. При охвате «дописанное» новый абзац и связи с непроверенным утверждением стоят под заголовком `CHECK THIS`, остальное — под `CONTEXT, ALREADY CHECKED`. Требования:

```
Find factual errors - first of all in dates, numbers, names, authorship and quotations - and links whose claim is wrong.
Also add the [[Article title|words]] markup to any knowledge that is named without it.
Return only what must change:
- fixes: pairs {"find", "replace"}; "find" is an exact piece of the text above, markup included, long enough to occur exactly once.
- links: only links that change: {"id": 123, "action": "fix", "claim": "...", "status": "..."} or {"id": 123, "action": "drop"}.
  A link you do not list is confirmed.
- corrections: one short Russian sentence per change, for the reader. Empty when nothing changed.
When everything is right, reply {"fixes": [], "links": [], "corrections": []}. Do not retell the card.
```

**Разбор ответа карточки** (`CardAnswerParser`, чистый, по образцу `RouteAnswerParser.cs:20-48`): объект от первой `{` до последней `}`; `description` — строка, обрезанная, переводы строк и пробелы вокруг них — один пробел (один абзац); пусто → `card-no-description`; не проходит `CardText.IsBalanced` → `card-brackets`. Связь отбрасывается (с причиной для журнала), если нет `to`, `family` не из кодов, `kind` или `claim` пусты после чистки; недопустимый `status` — `null`; `source` не `list` — считается `own`. Пределы длины: описание 4000, название 300, вид 100, утверждение 1000. `answer.Json` — принятый объект текстом, для `raw_output`.

**Что пишется в `atlas.generation`:**

| Обращение | Когда | Строка |
|---|---|---|
| карточка, «ещё» | в транзакции записи, вместе с результатом | `card`, версия запроса, модель, длительность, `raw_output` — объект ответа. При ошибке ИИ — ничего (B001, уточнение 5) |
| проверка | **до** обращения к ИИ, своей записью | `verify`, `product-verify-1`, `started_at` — часы сервиса; после удачи в транзакции результата — модель, длительность, `raw_output`. При неудаче — строка без ответа (исключение из правила B001, спека, «Изменения в B001») |

**Записанные ответы** (`ReplayGateway`, `Recorded`):

- Файл по-прежнему `<назначение>*.json` с `key`, `text`, `delayMs`; новое:
  - `"version": "product-card-more-1"` (необязательное) — файл отвечает только на запрос с этой версией. Без этого карточку и «ещё» одного знания не различить: назначение у обоих `card`, ключ — название. Порядок выбора: ключ и версия → ключ без версии → `"*"` и версия → `"*"` без версии; внутри ступени — первый по имени файла.
  - `"answers": [{"text": ..., "delayMs": 0}, ...]` вместо `text` — по одному на обращение, счёт — на файл с запуска сервиса (`ConcurrentDictionary<string, int>` в одиночке шлюза), после последнего повторяется последний.
  - в ответе `verify` строка `"$1"`, `"$2"`… на месте номера связи заменяется номером N-й связи запроса (шлюз берёт их из меток `[link N]` текста запроса). Иначе записанный ответ «снять связь» невозможен: `atlas.link.id` появляется только при записи карточки.
- `AiReply.Raw` шлюза остаётся `{"replay": файл}`, но для `card` и `verify` в базу он не идёт (решение 6); имя файла шлюз пишет в журнал (`LogInformation`: назначение, ключ, файл, номер ответа).
- Файлы в `src/Atlas.Tests/replay/` (ключи именованных — названия звёзд с статьёй и без карточки, выбирает исполнитель по `atlas_test`; список «файл — звезда — ветка» — в `src/Atlas.Tests/replay/README.md` для F002 и тестировщика):

| Файл | Ключ | Что даёт |
|---|---|---|
| `card-any.json` | `*`, `product-card-1` | годная карточка для любого знания: два упоминания, четыре связи `own` к известным статьям |
| `card-more-any.json` | `*`, `product-card-more-1` | абзац и одна связь |
| `verify-any.json` | `*` | `{"fixes":[],"links":[],"corrections":[]}` |
| `card-slow.json` | звезда А | `delayMs` 20 000, не меньше четырёх связей (дольше медианы 8 с) |
| `card-slow-2.json` | звезда J | `delayMs` 20 000 |
| `card-wait.json` | звезда K | `delayMs` 60 000 — замер кадра и восстановление после перезагрузки (F002) |
| `card-timeout.json` | звезда Б | `delayMs` 185 000 → `ai-timeout` |
| `card-broken.json` | звезда В | `text` не по форме → `ai-bad-answer` |
| `card-retry.json` | звезда Г | `answers`: не по форме, затем годный |
| `card-invented.json` | звезда Д | связь к названию, которого нет в базе |
| `card-checked.json`, `verify-fixes.json` | звезда Е | карточка и проверка к ней: одна правка текста, `{"id": "$2", "action": "drop"}`, непустые `corrections` |
| `verify-slow.json` | звезда Ж | `delayMs` 60 000 (критерий 3) |
| `verify-broken.json` | звезда З | `find`, которого нет в тексте → `failed` |
| `card-more-long.json` | звезда И, `product-card-more-1` | абзац длиннее описания — обрезка |
| `verify-queue-1.json`, `verify-queue-2.json` | звёзды L и M | `verify` по 120 000 — вторая ждёт около четырёх минут (очередь по одной) |
| `verify-drop-all.json` | звезда N — знание без статьи | `verify` снимает все связи (`$1`…`$n`) — у звезды нет путей |
| `card-more-slow.json` | звезда P, `product-card-more-1` | «ещё» с `delayMs` 20 000 (карточка — из `card-any`) |
| `card-more-broken.json` | звезда Q, `product-card-more-1` | «ещё» не по форме → `ai-bad-answer` |

Состав набора сведён с F002 (уточнение 16 F002): звёзды J, K, L, M, N, P, Q — по просьбе сессии неба.

## Порядок работ

Фазы можно раздавать задачами; внутри фазы тест пишется первым (стандарт §12).

- **Ф0. Проверки до кода (по часу каждая).** (а) читающий контекст на соединении и транзакции пишущего видит незафиксированные строки и черновик — тест на `atlas_test`; не вышло — запасной ход решения 4; (б) форма схемы `WrittenKnowledgeView` в `openapi/v1.json` (плоская или `allOf`) и что её понимает генератор типов неба; (в) `prompt_version` у обращений десяти описаний пробы в `atlas_test` не начинается с `product-`; (г) `DocumentationTests` принимает ответ 200 без тела у «повторить проверку».
- **Ф1. Чистое.** `CardText.Read` и `IsBalanced`, разборы трёх ответов, `VerifyFixes`, `MoreParagraph`, `LinkKindLabel`, `LinkKindLockKeys`, `VerifyScope`, `CardCheckRule`, `CardBoard` — с модульными тестами.
- **Ф2. Чтение.** Поля ответа, `CardReader`, согласованное чтение, медиана, коды ошибок и ресурсы. После фазы `GET` отдаёт новые поля у карточек пробы (`check = none`).
- **Ф3. Написать карточку.** `INameSettling`, соседи сверки, `CardSourceReader`, `CardRows`, `CardTurn`, `WrittenKnowledgeReader`, обработчик, адрес, записанные ответы `card`.
- **Ф4. Проверка.** `VerificationBudget`, `VerifyCard`, `RescanCards`, `VerificationWorker`, `RequestVerification`, записанные ответы `verify`.
- **Ф5. «Ещё».** Обработчик, адрес, охват «дописанное».
- **Ф6. Документы.** `.http`, описание OpenAPI, `replay/README.md`; стандарт сервиса: §8 (исключение для строки попытки проверки), §9 (`CardBoard` — не кеш), §4 (фоновая точка входа); реестр ADR и долга.

## Проверка

Тесты — на `atlas_test` (статья 25), ИИ — подставной по сценарию теста или записанные ответы. Новое в инфраструктуре тестов:

- `GateHooks`: `Answer: Func<AiRequest, string?>` — ответ по назначению, версии и тексту запроса (номера связей тест берёт из запроса); счётчики обращений по назначению. `ScriptedAi` зовёт его раньше словаря `Answers`.
- `CardFactory : GatedFactory` — фоновая служба работает, ИИ по сценарию, часы — `ManualTimeProvider`; настройка `Atlas:Verification:DailyCap` — параметр.
- Тесты, которым проверка не нужна, идут с `DailyCap = 0`: карточка сразу `deferred`, фон ИИ не зовёт и ничего не пишет.
- **Тест на пишущем экземпляре дожидается конца фоновой проверки до очистки** (заслонка в `AiBefore` или состояние `done`/`failed`/`deferred` в `GET`): иначе фон допишет строки после `RowWatermark` и копия станет грязной (стандарт §12).
- Строки, бывшие в копии, тесты не меняют: «карточка пробы» для проверки по просьбе заводится тестом (SQL, версия запроса не `product-…`), как `AddCardAsync` в `KnowledgeTests`.
- «Проверки нет» (экземпляр без записи, карточка пробы) проверяется не ожиданием: тест сам отправляет `RescanCards` через область служб и смотрит счётчик обращений `verify`.

| К | Что меняется | Чем проверяется |
|---|---|---|
| 1 | Всё | `dotnet build`, `dotnet test` без предупреждений; `TestDatabase` называет базу |
| 2 | Замок, проверка под замком; пробный прогон | `CardRaceTests`: B остановлен заслонкой перед входом в замок, A пишет и выходит, B получает 200, обращений `card` — одно. `CardDryTests` на `ForceDryFactory`: 200, слова без скобок, один абзац, `ai_created`, 1–6 путей с семейством, видом, утверждением и статусом, `ways` = связи карточки, `dry = true`, `check = none`; число строк `atlas` прежнее (`AtlasRowsAsync`). Тест равенства: тот же записанный ответ на пишущем экземпляре и в пробном прогоне даёт одинаковые ответы с точностью до `dry`, `check` и номеров новых знаний (`null`) |
| 3 | Запись, чтение, медиана | `CardTests`: проверка остановлена заслонкой — `GET` равен ответу `POST`, `check = pending`; до нажатия `cardWritingP50Seconds = 8`; после пяти записей — медиана; в базе одно обращение `card`, действующее описание, связи с утверждениями, строка сверки на каждое название. Руками на 5093 — `verify-slow.json` |
| 4 | Повтор без ИИ | Второй `POST` — та же карточка, счётчик обращений `card` и число строк `generation` прежние |
| 5 | 409 и `cardWriting` | `CardRaceTests`: ИИ остановлен заслонкой; второй `POST` — 409 `card-in-progress`; `GET` — `cardWriting = true`; после — `false`; ИИ вызван раз |
| 6 | Новое знание | Ответ с выдуманным названием: путь с номером; `GET` по номеру — 200, `origin = ai`. Гонка двух карточек с одним новым названием — одно знание (по образцу `NewNameRaceTests`) |
| 7 | Проверка, исправления | `VerifyTests`: сценарный ответ с правкой, `drop` и `corrections` → `ai_verified`, новый текст, `corrections`, снятой связи нет, упоминания прежних слов ведут к прежним знаниям; в базе `verify`, новая действующая версия, прежняя недействующая. Новая фабрика на той же копии — `corrections` те же (перезапуск). Пустой ответ — `ai_verified`, текст и связи прежние. Настоящий ИИ — тестировщик на `atlas_try`, руками |
| 8 | Неудачи, «повторить проверку», охват | Модульно: `VerifyFixes` — `find` не найден, дважды, пересечение, пустой итог, незакрытые скобки; `VerifyAnswerParser` — чужой и повторный номер связи. Сценарно: неудача → `ai_created`, `failed`, от проверки только строка попытки без ответа; `POST .../verification` → 202; повтор при остановленном ИИ → 202, обращение одно; проверенная → 200; `ForceDryFactory` и `dry=true` → 409 `verification-off`; предел → 409 `verification-cap`. «Неудача → „ещё“ → удача»: в запросе второй проверки нет заголовка `CHECK THIS` (вся карточка), `ai_verified` только после неё. «Ещё» во время проверки: ИИ проверки остановлен, «ещё» записано, проверка отпущена — результат отброшен, версия «ещё» проверена следом |
| 9 | Обход, предел, смена дня | `VerificationCapTests`: пять карточек записаны при `DailyCap = 0`; фабрика с `DailyCap = 2` — ровно два обращения `verify` (одно сценарно неудачное), три `deferred`; новая фабрика в те же сутки — ноль обращений; остановка фабрики посреди обращения — строка попытки есть, счёт сохранён; `Clock.Advance` за полночь — оставшиеся встают в очередь. Карточка пробы: `check = none`, обращений нет до просьбы. `ForceDryFactory`: после `RescanCards` обращений нет. Знание без карточки в обход не попадает |
| 10 | Ошибки | `CardErrorTests`: неизвестный номер — 404 `not-found`; `AiBefore` двигает часы за 190 с — 504 `ai-timeout`; ответ без годной связи — 502 `ai-bad-answer`; число строк прежнее; `type` и русский `detail` (`ProblemBodyTests`, `MessageResourcesTests`, `ErrorCodesTests`) |
| 11 | Обрыв | Клиент отменяет запрос, пока ИИ остановлен; заслонка отпущена — `GET` отдаёт карточку (образец — обрыв вопроса в `SubmissionTests`) |
| 12 | «Ещё» | `MoreTests`: шесть связей + «ещё» → два абзаца, новых путей ≤ 2, всего ≤ 8, `extended = true`, `pending`; второе «ещё» — та же карточка, обращений не прибавилось; длинный абзац обрезан по предложению (и модульно — `MoreParagraphTests`); два одновременных — одно обращение и 409, повтор — 200 без ИИ; обрыв — `cardWriting = true`, затем `extended = true`; без карточки — 404 `card-missing`; запрос проверки после «ещё» на проверенной карточке несёт `CHECK THIS` с новым абзацем; прежние упоминания ведут к прежним знаниям |
| 13 | Упоминания | `CardTextTests`: позиции в UTF-16, в том числе со знаком вне основной плоскости перед упоминанием; сценарно: `description.Substring(start, length)` — слово упоминания, `to` — его знание |
| 14 | Описание | `ContractTests` (тринадцать адресов, файл `.http` спрашивает каждый), `DocumentationTests` (описания, коды, примеры, 403 у трёх новых `POST`), `ArchitectureTests` |

Ещё: `CardBoardTests` (замок: 409, ожидание за `Applying`, счётчик изменений, очередь по знанию); `ReplayGatewayTests` (версия, `answers`, `$N`); `KnowledgeReaderTests` — согласованное чтение: заслонка между снимком и вторым чтением отметок, запись проходит, чтение повторено; `LinkKindRaceTests` — две карточки с одной формулировкой в разном регистре дают один вид.

## Риски и что не проверено

1. **Читающий контекст на пишущей транзакции** (решение 4) с Npgsql и `EFCore.NamingConventions` не опробован. Проверка — Ф0(а); запасной ход назван.
2. **`prompt_version` карточек пробы** не смотрели. Если у них версия начинается с `product-`, обход поставит их на проверку вопреки §150 — тогда признак «написана сервисом» сужается до точных версий `product-card-…` и `product-verify-…`. Ф0(в).
3. **Качество ответа проверки.** `find` «ровно один раз» настоящий ИИ может не выдержать — тогда проверка будет часто `failed` и тратить предел впустую. Замер — тестировщик на `atlas_try` с настоящим ИИ (критерий 7): доля `failed` на десяти карточках. Больше трёх из десяти — правка запроса новой версией `product-verify-2`, без изменения спеки.
4. **Запрос карточки новый** (статья 27): время ответа и доля годных связей с сотней кандидатов не мерены в продукте (проба 017 — 7 с на другом запросе). Замер — те же десять карточек.
5. **Одна проверка за раз и ожидание замка «ещё».** Запись проверки ждёт, пока пишется «ещё» (до 190 с): очередь стоит. Для одного автора приемлемо.
6. **Полночь по часам ПК** при переводе часов и смене пояса: сутки считаются по `TimeProvider.LocalTimeZone` на момент счёта; в худшем случае — несколько лишних или недостающих проверок в сутки перевода.
7. **Словарь видов** сравнивается в памяти по семействам карточки; при тысячах видов на семейство понадобится индекс по `lower(label)` — миграцией, не сейчас.
8. **Гарантии — для одного экземпляра сервиса** (замок, очередь, предел). Два пишущих экземпляра на одной базе превысят предел и дважды проверят карточку; как и в ADR 0010, второй экземпляр — только с общим замком.
9. **Тестовая копия и фон:** любая фабрика поднимает фоновую службу; она делает один запрос обхода при запуске. В копии карточек сервиса нет, пока их не напишет тест, а тест их убирает.
10. **Не проверено GPT:** этот план и ADR 0011.

**Сверка с конституцией.** 10 — ступени и пометки по спеке, каждое обращение — строка `generation`, попытка проверки — тоже. 11 — сверка по правилу B001 без изменений, пути звезды с карточкой — только её связи. 12 — очередей к автору нет. 13 — миграций нет, строки не удаляются. 14 — пишется только слой автора; из черновика читается. 15 — тексты ошибок в ресурсах, запросы по-английски. 22 — служба хоста в процессе, без брокеров и новых пакетов. 24 — два обращения на карточку, предел проверок из базы. 25 — тесты на копии. 27 — запросы и разбор написаны заново. Расхождений нет.

**Долг, который оставляет план** (в `docs/tech-debt.ru.md` вносит сессия бэкенда):

- Третий замок в памяти процесса (`CardBoard` рядом с `SubmissionLock` и `KeyedLocks`) — к TD-29: общий замок до второго экземпляра.
- `corrections` читаются из `raw_output`; при следующей правке схемы — свой столбец. Тогда же — `model` попытки без ответа (сейчас пустая строка) и уникальность вида связи без учёта регистра.
- Поле `version` и подстановка `$N` в записанных ответах — расширение механизма B001, которого нет в тексте B001 и B003.
- `KnowledgeReader` делает больше десяти запросов на чтение (TD-14 растёт): теперь в одной транзакции.

## Отступления от спеки

**Снято спекой 1.0.3** (технические уточнения, выбор ассистента): пункты 1, 3, 4, 5, 6, 7 и 9 внесены в текст спеки. Пункты 10 и 11 — выбор ассистента, автор может отменить: окно `pending` до конца первого обхода; предел при постановке учитывает стоящие в очереди. Названия отброшенных связей знаний не заводят (пункт 5) — тоже выбор ассистента.

Поведение план не меняет. Ниже — места, где спека неточна или молчит и план выбрал прочтение; правка текста — следующей версией спеки, по решению сессии бэкенда и автора.

1. **UC-1: «ИИ недоступен — 503 `ai-unavailable`».** В B001 и в коде — 502 (`ProblemTable.cs:52`). План оставляет 502; в спеке опечатка.
2. **Критерий 2, «запрос, ждавший замка».** По уточнению 2 второй запрос во время записи получает 409, а не ждёт. Ждать замок запрос может только за короткой записью проверки. Тест воспроизводит смысл — проверку карточки под замком.
3. **Записанные ответы:** карточку и «ещё» одного знания по назначению и ключу не различить; ответ «снять связь» не записать без номера связи. План добавляет поле `version` и подстановку `$N`.
4. **`raw_output` — «то, что написала модель».** Столбец `jsonb`: пишется принятый JSON-объект, а не текст с ограждениями.
5. **Критерий 3, «строка сверки на каждое название из ответа».** План пишет строки для связей, прошедших отбор, и всех упоминаний; названия отброшенных связей не пишутся и знаний не заводят.
6. **Тело ответов 202 и 200 у «повторить проверку»** спека не задаёт — план отдаёт пустое.
7. **`ways[].to` допускает `null`** (пробный прогон) — меняется тип поля B001; в разделе «Изменения в B001» спеки этого нет.
8. **`dry` у ответа `POST`** — отдельная схема `WrittenKnowledgeView`; у `GET` поля нет.
9. **Код 404 у «повторить проверку» без карточки** — `card-missing` (спека называет только статус).
10. **Между запуском и концом первого обхода** карточка сервиса `ai_created` читается как `pending` — спека этого окна не описывает.
11. **Дневной предел при постановке** учитывает и стоящие в очереди — так сдерживается обещание «принятых и потерянных просьб не бывает».
