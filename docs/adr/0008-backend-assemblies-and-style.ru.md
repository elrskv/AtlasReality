# ADR 0008 — сервис делится на четыре сборки; сценарий — папка, тип — файл; свои службы за интерфейсами; ошибки — исключения

- **Статус:** направление — решение автора (§97); устройство — предложение ассистента, действует по §98. Написал Opus вместо Fable (у Fable кончился лимит); проверка по §99 — ревью Opus 9 декабря, 12 находок разобраны. **GPT не проверял, Fable не проверял** — проверят после сброса лимитов.
- **Дата:** 9 декабря 2026
- **Основание:** обсуждение 2, §96–97; реестр технического долга [`../tech-debt.ru.md`](../tech-debt.ru.md), пункты TD-01–TD-08
- **Английская версия:** [`0008-backend-assemblies-and-style.en.md`](0008-backend-assemblies-and-style.en.md)
- **Заменяет:** предложения ассистента в [ADR 0001](0001-backend-application-shape.ru.md) «один запускаемый проект» и «Clean Architecture с четырьмя проектами — отклонено»; в [ADR 0003](0003-data-access-ef-core.ru.md) — «обработчик берёт `DbContext` напрямую» (теперь через интерфейсы `IAtlasDb` и `IAtlasReadDb`)

## Контекст

Посмотрев код сервиса B001 (3,5 тысячи строк, один проект `Atlas.Service`), автор написал: всё в одной сборке плохо при расширении, комментариев мало, использования DI не видно, есть ли Swagger (§96). Затем автор решил делать структурный и стилистический рефакторинг (§97). Поведение сервиса и контракт API не меняются, поэтому новая спека не пишется.

## Решение

**[Р, §97]**
- Четыре сборки: `Atlas.Domain` (сущности, правила), `Atlas.Application` (сценарии по фичам, MediatR), `Atlas.Infrastructure` (EF Core, миграции, ИИ), `Atlas.Api` (адреса, хост). Тесты отдельно.
- Сценарий — папка, в ней тип на файл: `Features/Questions/AskQuestion/` — `Command.cs`, `Handler.cs`, `Endpoint.cs`, `Request.cs`. Новый класс заводится, только когда без него нельзя, и лежит в папке по своей ответственности.
- У своих служб есть интерфейсы, всё приходит через конструктор. `new` служб в коде нет. `static` — только для чистых утилит без зависимостей.
- Ошибки — исключения и один общий обработчик, который превращает их в ProblemDetails. Это заменяет `Result<T>` и `Failure`.

**[Р, §96]** В коде больше комментариев.

**Остаются:** срезы по фичам (§63) — внутри `Atlas.Application`; MediatR `[12.5.0]` ([ADR 0005](0005-mediator-library-license.ru.md)); EF Core ([ADR 0003](0003-data-access-ef-core.ru.md)); два входа в базу ([ADR 0002](0002-mediator-and-cqrs.ru.md)).

## Предложения ассистента

**Сборки и ссылки** (так сделано в TD-01, коммит 00aec7e).

| Сборка | Ссылается на | Что внутри |
|---|---|---|
| `Atlas.Domain` | ни на что своё, без пакетов | сущности слоя автора, коды (`Codes/`), чистые правила сверки (`ReconciliationRule`, `NameScore`, `FirstLook`, `Resolution`) |
| `Atlas.Application` | Domain; `MediatR [12.5.0]`, `Microsoft.EntityFrameworkCore` (без поставщика); `FrameworkReference Microsoft.AspNetCore.App` | `Features/<Фича>/<Сценарий>/`; общее фичи — в её папке; `Common/` — метки команд и запросов, конвейер, ошибки, `IEndpoint`, очистка текста, текст запроса к ИИ и разбор ответа; интерфейсы того, что реализует Infrastructure |
| `Atlas.Infrastructure` | Application, Domain; EF Core Relational, Npgsql | `Persistence/` — два `DbContext`, сущности черновика, конфигурации, миграции, команда `migrate`, пробный прогон, транзакции записи; `Readers/` — чтение на SQL PostgreSQL; `Ai/` — `claude -p` и `replay`; `Settings/` |
| `Atlas.Api` | Application, Infrastructure | `Program.cs`, сборка служб, обработчик исключений, `wwwroot`, `openapi/v1.json`, `Atlas.Api.http`, `appsettings*.json` |
| `Atlas.Tests` | все четыре | сценарии через `WebApplicationFactory<Program>`, модульные тесты |

- **Запускаемый проект — `Atlas.Api`.** Имя `Atlas.Service` остаётся у пробы 017 (`prototype/service/Atlas.Service`). Разделы настроек (`Atlas:Db`, `Atlas:Ai`, `Atlas__…`) не меняются.
- **Видимость и регистрация.** Контракт между сборками (интерфейс, который одна объявляет, а другая реализует; исключения; `IDryRunScope`) — `public`. Реализации — `internal`. Каждая сборка регистрирует себя сама: `AddAtlasApplication()` сканирует сборку Application (обработчики MediatR, адреса `IEndpoint`, проверку входа), `AddAtlasInfrastructure()` — контексты, читатели, ИИ. `Atlas.Api` только зовёт их.
- **Адрес лежит рядом с обработчиком** — в `Atlas.Application`, как в примере автора. Application ссылается на ASP.NET Core как на часть платформы, иначе сценарий разъехался бы по двум сборкам. Проверка входа Minimal API — генератор кода; он описывает адреса той сборки, где вызван `AddValidation()`. Поэтому `AddValidation()` и пространства перехватчиков включены в `Atlas.Application` (найдено ревью: после переноса слишком длинный вопрос проходил со статусом 200, исправлено в 14f5ca3, закреплено тестами).
- **База из Application.** Обработчики видят `IAtlasDb` (пишущий вход: `DbSet` слоя автора, `SaveChangesAsync`) и `IAtlasReadDb` (читающий: знания, вопросы, шаги маршрута). Их реализуют `AtlasDbContext` и `AtlasReadDbContext`. LINQ по `DbSet` остаётся в обработчике; репозиториев на каждую сущность нет. **Черновик в Application не виден:** его сущности (`DraftName`, `DraftArea`, `NameLookup`…) лежат в `Infrastructure/Persistence`, читаются только в `Infrastructure/Readers`. Перезаливаемый слой не попадает в Domain.
- **SQL PostgreSQL — только в Infrastructure.** Сверка имён, чтение знания и неба, `draft.first_ways` — в `Infrastructure/Readers` за интерфейсами `INameReconciler`, `IKnowledgeReader`, `ISkyReader`.
- **Транзакция записи** — `IWriteTransactions.BeginAsync()` из Application, реализация в Infrastructure. Она возвращает `IWriteTransaction` (`IAsyncDisposable`) с `LockAsync(вид, номер)` (`pg_advisory_xact_lock`) и `CommitAsync()`. Правила: в пробном прогоне `CommitAsync` ничего не делает, откат — за шагом конвейера; транзакция, закрытая без `CommitAsync` (в том числе из-за исключения), откатывается; любая запись мимо `SaveChangesAsync` идёт только внутри неё.
- **Интерфейсы получают** (TD-03): `IAiGateway`, `IQuestionAnswering` (сейчас `new QuestionAnswering(...)` и `static`-помощники), `IQuestionReader` (чтение вопроса — LINQ по `IAtlasReadDb`, SQL в нём нет, поэтому реализация лежит в `Application/Features/Questions`, стандарт кода, §2), `ITrailStore` (сессия через `IHttpContextAccessor`; реализация остаётся в `Application/Features/Travel` — это не SQL и не внешняя система). Чистые утилиты остаются `static`: `HumanText.Clean`, `RoutePrompt`, `RouteAnswerParser`, `ReconciliationRule`. Время — `TimeProvider`.
- **Исключения** (TD-04) — в `Application/Common/Errors`: базовое `AtlasException` и по одному на код. Одна таблица «исключение → `status`, `title`, `type`» переезжает из нынешнего `Problems.ToProblem`, наружу идут те же `status`, `title`, `type`, `detail`:

  | Исключение | status | type |
  |---|---|---|
  | `InvalidInputException` | 400 | `invalid-input` |
  | `NotFoundException` | 404 | `not-found` |
  | `NothingBehindException` | 409 | `nothing-behind` |
  | `AiBadAnswerException` | 502 | `ai-bad-answer` |
  | `AiUnavailableException` | 502 | `ai-unavailable` |
  | `AiTimeoutException` | 504 | `ai-timeout` |

  Бросает тот, кто знает причину: обработчик или шлюз ИИ. В `Atlas.Api` один `IExceptionHandler` пишет ProblemDetails по таблице. Правило «500 `unexpected` без подробностей» применяется только к исключениям, которые не `AtlasException`; сейчас `CustomizeProblemDetails` переписывает в `unexpected` любой ответ с исключением — это правится вместе с TD-04. Ответы 400 и 404, которые строит сам фреймворк, сопоставляются по-прежнему. Тест контракта сравнивает тело ProblemDetails целиком для каждого кода.
- **Имена в журнале и в OpenAPI.** Типы сценария называются одинаково в каждой папке (`Command`, `Handler`, `Request`). Поэтому имя схемы OpenAPI строится как имя папки сценария плюс имя типа (`AskQuestion` + `Request` = `AskQuestionRequest`, как сейчас), а журнал и диагностика пишут имя сценария из пространства имён, не `typeof(T).Name`.
- **Что не ломается.** Пробный прогон откатывает запись в `finally` шага конвейера, поэтому исключение откату не мешает. Адреса, которые зовут ИИ, передают `ApplicationStopping`, а не токен запроса (§60). Изменилось одно (TD-04): ожидаемые ошибки идут через `ExceptionHandlerMiddleware`, а он очищает уже выставленные заголовки ответа и добавляет `Cache-Control: no-cache,no-store`, `Pragma: no-cache`, `Expires: -1`. Тело, статус и тип содержимого прежние; заголовки ответа об ошибке в контракт не входят.
- **Неизменность OpenAPI.** Пути, `operationId`, коды ответов, схемы и их имена не меняются ни в одном коммите. Заголовок документа и теги — от имени сборки: в TD-01 они стали `Atlas.Api` вместо `Atlas.Service` (это не контракт). Описания (`description`, `summary`) и примеры (`example`) меняются только в коммитах комментариев (TD-05) и документации Swagger (TD-06, после утверждения B001 1.1); их разница просматривается глазами.
- **Порядок коммитов** — каждый собирается без предупреждений и проходит все тесты:
  1. TD-01 (сделано): четыре сборки; интерфейсы входа в базу, транзакций и читателей; SQL — в `Infrastructure/Readers`. Логика не тронута; временно остаются `Result<T>`, вложенные типы, `new QuestionAnswering`.
  2. TD-02: папка на сценарий, тип на файл.
  3. TD-03: `IQuestionAnswering`, `IQuestionReader`, `ITrailStore`; уход от `new` и `static`-помощников.
  4. TD-04: исключения вместо `Result<T>`.
  5. TD-05 и TD-07: комментарии, пояснение к меткам MediatR.

  После каждого: `dotnet build` без предупреждений; все тесты на пересозданной `atlas_test`; OpenAPI — как сказано выше; `migrate --compare` — различий нет. Ревью каждого коммита — по статье 18 и §99.
- **Swagger UI (TD-06)** — после TD-05 и после утверждения B001 версии 1.1. Автор решил: документация API ведётся через Swagger (§102); уточнение 1 версии 1.0 («интерфейс не ставится») отменено новой версией спеки.
- **Миграции** — в `Infrastructure/Persistence/Migrations`; номера не меняются, история в базе их узнаёт; в снимке модели сменились только имена типов. `src/tools/add-migration.cs` — приложение-файл, а не `dotnet ef`: оно подключает `Atlas.Infrastructure` и пишет миграцию в её папку. Команда `migrate` запускается из папки `src/Atlas.Api`.

## Дополнение 1 — проверка входа на FluentValidation (§101)

**[Р, §101]** Проверка входных данных сервиса — на FluentValidation. Сделано в TD-09, коммит 0b4d9cc; ревью Opus по §99, GPT и Fable не проверяли.

Предложения ассистента:
- **Пакеты** `FluentValidation` и `FluentValidation.DependencyInjectionExtensions` версии 12.2.0, лицензия Apache-2.0 (прочитано в `.nuspec` обоих пакетов на nuget.org). Версия закреплена точно, `[12.2.0]`, как MediatR (ADR 0005): переход на новую — после проверки лицензии. Ссылается на них только `Atlas.Application`.
- **Валидатор лежит рядом с командой или запросом:** `Features/<Фича>/<Сценарий>/Validator.cs`, `internal sealed class Validator : AbstractValidator<Command>`. Валидаторы находит `AddValidatorsFromAssembly` в `AddAtlasApplication()`, с внутренними типами.
- **Шаг конвейера** `ValidationBehavior` запускает все валидаторы запроса до обработчика и бросает `InvalidInputException` с текстом первой ошибки — наружу 400 `invalid-input`, тело то же, что раньше давал обработчик. Порядок шагов: журнал, проверка, пробный прогон. Отказ попадает в журнал вместе со временем; до проверки ничего не записано, откатывать нечего.
- **Два слоя, у каждого своё.** Атрибуты Minimal API (`[Required]`, `[StringLength]`, `[Range]`) остаются на границе: они проверяют форму запроса и дают ограничения схемы OpenAPI (`maxLength`, `minimum`), без них изменился бы контракт. Валидаторы держат правила команды: вопрос не пуст после очистки текста, номер следующего вопроса от 1 до 3. Правила, которым нужна база (знания нет, позади ничего нет), остаются в обработчиках.
- **Валидатор не ходит в базу и во внешние системы:** проверка — чистая функция команды.

## От чего отказались

- Адреса в `Atlas.Api`, обработчики в `Atlas.Application`: один сценарий в двух сборках, а автор держит адрес рядом с обработчиком.
- Application без EF Core, только свои репозитории: репозиторий на каждую сущность ради одного разработчика — церемония. LINQ по `DbSet` за интерфейсом контекста даёт ту же границу.
- Сущности черновика в Domain: перезаливаемый слой и служебное представление `name_lookup` — не предметная область автора.
- Отдельная сборка `Atlas.Contracts` для типов ответа: ответы принадлежат срезам (стандарт кода, §3), а второго клиента на .NET нет.
- Закрепить в OpenAPI старое имя `Atlas.Service`: оно уже принадлежит пробе, а заголовок и теги — не контракт.

## Следствия

- Новое правило видно на сборке: Domain не может сослаться на EF Core, Application — на Npgsql и на Infrastructure.
- Файлов больше: сценарий из одного файла становится папкой из трёх–пяти. Это цена, которую выбрал автор.
- `Atlas.Application` знает ASP.NET Core — отступление от «чистой» схемы ради целого среза — и сам включает генератор проверки входа.
- Вместе с TD-01 правятся: `.claude/launch.json` (конфигурации `product*` смотрят в `src/Atlas.Api`, записанные ответы — `src/Atlas.Tests/replay`), `src/sky/package.json` (путь к описанию OpenAPI — сессия неба), `CLAUDE.md` и навык `db-design` (запуск `migrate`), стандарт кода сервиса (версия 0.3).

## Когда пересматривать

- Появился второй клиент на .NET или второй хост — тогда отдельная сборка контрактов или адреса в хосте.
- Application понадобился без веба (фоновая обработка, консоль) — тогда адреса уходят в `Atlas.Api`.
- Fable или GPT при проверке находят ошибку в устройстве — правка этого ADR.
