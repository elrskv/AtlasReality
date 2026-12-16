# ADR 0008 — сервис делится на четыре сборки; сценарий — папка, тип — файл; свои службы за интерфейсами; ошибки — исключения

- **Статус:** направление — решение автора (§97); устройство — предложение ассистента, действует по §98. Написал Opus вместо Fable (у Fable кончился лимит); проверка по §99 — ревью Opus 9 декабря, 12 находок разобраны. Ревью Fable 9 декабря после сброса лимита — 11 находок (TD-12): документы поправлены сразу, код — после TD-06. **GPT не проверял** — проверит после сброса дневного предела. Где лежат адреса, автор решил в §104: дополнение 2 (написал Fable 9 декабря), основной текст поправлен под него.
- **Дата:** 9 декабря 2026
- **Основание:** обсуждение 2, §96–97, §101, §104; реестр технического долга [`../tech-debt.ru.md`](../tech-debt.ru.md), пункты TD-01–TD-08
- **Английская версия:** [`0008-backend-assemblies-and-style.en.md`](0008-backend-assemblies-and-style.en.md)
- **Заменяет:** предложения ассистента в [ADR 0001](0001-backend-application-shape.ru.md) «один запускаемый проект» и «Clean Architecture с четырьмя проектами — отклонено»; в [ADR 0003](0003-data-access-ef-core.ru.md) — «обработчик берёт `DbContext` напрямую» (теперь через интерфейсы `IAtlasDb` и `IAtlasReadDb`)

## Контекст

Посмотрев код сервиса B001 (3,5 тысячи строк, один проект `Atlas.Service`), автор написал: всё в одной сборке плохо при расширении, комментариев мало, использования DI не видно, есть ли Swagger (§96). Затем автор решил делать структурный и стилистический рефакторинг (§97). Поведение сервиса и контракт API не меняются, поэтому новая спека не пишется.

## Решение

**[Р, §97]**
- Четыре сборки: `Atlas.Domain` (сущности, правила), `Atlas.Application` (сценарии по фичам, MediatR), `Atlas.Infrastructure` (EF Core, миграции, ИИ), `Atlas.Api` (адреса, хост). Тесты отдельно.
- Сценарий — папка, в ней тип на файл: `Features/Questions/AskQuestion/` — `Command.cs`, `Handler.cs`, `Endpoint.cs`, `Request.cs`. Новый класс заводится, только когда без него нельзя, и лежит в папке по своей ответственности.
- **[Р, §104]** уточняет пример: адреса API лежат в `Atlas.Api`, папки повторяют сценарии `Atlas.Application` (`Api/Features/Questions/AskQuestion/Endpoint.cs`); `Atlas.Application` от ASP.NET Core не зависит. Устройство — дополнение 2.
- У своих служб есть интерфейсы, всё приходит через конструктор. `new` служб в коде нет. `static` — только для чистых утилит без зависимостей.
- Ошибки — исключения и один общий обработчик, который превращает их в ProblemDetails. Это заменяет `Result<T>` и `Failure`.

**[Р, §96]** В коде больше комментариев.

**Остаются:** срезы по фичам (§63) — внутри `Atlas.Application`; MediatR `[12.5.0]` ([ADR 0005](0005-mediator-library-license.ru.md)); EF Core ([ADR 0003](0003-data-access-ef-core.ru.md)); два входа в базу ([ADR 0002](0002-mediator-and-cqrs.ru.md)).

## Предложения ассистента

**Сборки и ссылки** (так сделано в TD-01, коммит 00aec7e). Перенос файлов попал не в него, а в коммиты журнала 3867bdd и 762ffdc другой сессии — она закоммитила общий индекс целиком; от 3867bdd до 00aec7e дерево не собирается. История публичная и не переписывается (найдено ревью Fable).

| Сборка | Ссылается на | Что внутри |
|---|---|---|
| `Atlas.Domain` | ни на что своё, без пакетов | сущности слоя автора, коды (`Codes/`), чистые правила сверки (`ReconciliationRule`, `NameScore`, `FirstLook`, `Resolution`) |
| `Atlas.Application` | Domain; `MediatR [12.5.0]`, `FluentValidation [12.2.0]`, `Microsoft.EntityFrameworkCore` (без поставщика); ASP.NET Core — нет **[Р, §104]** | `Features/<Фича>/<Сценарий>/` — команда или запрос, обработчик, валидатор; общее фичи — в её папке; `Common/` — метки команд и запросов, конвейер, исключения, текст запроса к ИИ и разбор ответа; интерфейсы того, что реализуют Infrastructure и Api |
| `Atlas.Infrastructure` | Application, Domain; EF Core Relational, Npgsql; ASP.NET Core — нет (дополнение 2) | `Persistence/` — два `DbContext`, сущности черновика, конфигурации, миграции, команда `migrate`, пробный прогон, транзакции записи; `Readers/` — чтение на SQL PostgreSQL; `Ai/` — `claude -p` и `replay`; `Network/` — план прослушивания, адаптеры ПК, роутер домашней сети (B002); `Settings/` — настройки и их проверки |
| `Atlas.Api` | Application, Infrastructure; ASP.NET Core | `Features/<Фича>/<Сценарий>/` — `Endpoint.cs`, `Request.cs` **[Р, §104]**; `Platform/` — сборка служб, `Commands` (разбор командной строки: сервис, `migrate`, `home-network remember`), `IEndpoint`, проверка формы запроса, ошибки в ProblemDetails, Swagger, тексты ответов (`Localization`, ADR 0009), сеть (`Network`) и файлы неба (`Sky`, B002); след в сессии; `Program.cs`, `openapi/v1.json`, `Atlas.Api.http`, `appsettings*.json` |
| `Atlas.Tests` | все четыре | сценарии через `WebApplicationFactory<Program>`, модульные тесты |

- **Запускаемый проект — `Atlas.Api`.** Имя `Atlas.Service` остаётся у пробы 017 (`prototype/service/Atlas.Service`). Разделы настроек (`Atlas:Db`, `Atlas:Ai`, `Atlas__…`) не меняются.
- **Видимость и регистрация.** Контракт между сборками (интерфейс, который одна объявляет, а другая реализует; исключения; `IDryRunScope`) — `public`. Реализации — `internal`. Команды, запросы и их ответы — тоже контракт: их отправляет `Atlas.Api` (дополнение 2). Каждая сборка регистрирует себя сама: `AddAtlasApplication()` сканирует сборку Application (обработчики MediatR, валидаторы), `AddAtlasInfrastructure()` — контексты, читатели, ИИ, `AddAtlasPlatform()` в `Atlas.Api` зовёт их и добавляет своё: адреса, проверку формы запроса, ошибки, сессию.
- **Адреса лежат в `Atlas.Api`, папки повторяют сценарии [Р, §104].** `Atlas.Api/Features/Questions/AskQuestion/Endpoint.cs` — адрес сценария `Atlas.Application/Features/Questions/AskQuestion/`. `Atlas.Application` на ASP.NET Core не ссылается. До §104 адреса лежали в Application по прочтению ассистента (пример §97); автор выбрал иначе. Проверка входа Minimal API — генератор кода; он описывает адреса той сборки, где вызван `AddValidation()`, поэтому `AddValidation()` переезжает вместе с адресами (после первого переноса слишком длинный вопрос проходил со статусом 200 — 14f5ca3; тесты это держат). Что именно переезжает — дополнение 2.
- **База из Application.** Обработчики видят `IAtlasDb` (пишущий вход: `DbSet` слоя автора, `SaveChangesAsync`) и `IAtlasReadDb` (читающий: знания, вопросы, шаги маршрута). Их реализуют `AtlasDbContext` и `AtlasReadDbContext`. LINQ по `DbSet` остаётся в обработчике; репозиториев на каждую сущность нет. **Черновик в Application не виден:** его сущности (`DraftName`, `DraftArea`, `NameLookup`…) лежат в `Infrastructure/Persistence`, читаются только в `Infrastructure/Readers`. Перезаливаемый слой не попадает в Domain.
- **SQL PostgreSQL — только в Infrastructure.** Сверка имён, чтение знания и неба, `draft.first_ways` — в `Infrastructure/Readers` за интерфейсами `INameReconciler`, `IKnowledgeReader`, `ISkyReader`.
- **Транзакция записи** — `IWriteTransactions.BeginAsync()` из Application, реализация в Infrastructure. Она возвращает `IWriteTransaction` (`IAsyncDisposable`) с `LockAsync(вид, номер)` (`pg_advisory_xact_lock`) и `CommitAsync()`. Правила: в пробном прогоне `CommitAsync` ничего не делает, откат — за шагом конвейера; транзакция, закрытая без `CommitAsync` (в том числе из-за исключения), откатывается; любая запись мимо `SaveChangesAsync` идёт только внутри неё.
- **Интерфейсы получают** (TD-03): `IAiGateway`, `IQuestionAnswering` (сейчас `new QuestionAnswering(...)` и `static`-помощники), `ITrailStore` (интерфейс — в `Application/Features/Travel`; реализация на сессии через `IHttpContextAccessor` — в `Atlas.Api`, дополнение 2). `IQuestionReader` из TD-03 убирается: у него один потребитель, это прокладка (дополнение 2). Чистые утилиты остаются `static`: `SubmissionText.Canonical` (`HumanText.Clean` удалён в B001 1.4), `RoutePrompt`, `RouteAnswerParser`, `ReconciliationRule`. Время — `TimeProvider`.
- **Исключения** (TD-04) — в `Application/Common/Errors`: базовое `AtlasException`, код `ProblemCode` и по одному исключению на код. Таблица «код → `status`, `title`, `type`» и всё остальное про ProblemDetails — в `Atlas.Api/Platform/Errors` (дополнение 2): Application не знает кодов HTTP. Наружу идут те же `status`, `title`, `type`, `detail`:

  | Исключение | status | type |
  |---|---|---|
  | `InvalidInputException` | 400 | `invalid-input` |
  | `NotFoundException` | 404 | `not-found` |
  | `NothingBehindException` | 409 | `nothing-behind` |
  | `AiBadAnswerException` | 502 | `ai-bad-answer` |
  | `AiUnavailableException` | 502 | `ai-unavailable` |
  | `AiTimeoutException` | 504 | `ai-timeout` |

  Бросает тот, кто знает причину: обработчик или шлюз ИИ. В `Atlas.Api` один `IExceptionHandler` пишет ProblemDetails по таблице. Правило «500 `unexpected` без подробностей» применяется только к исключениям, которые не `AtlasException`; до TD-04 `CustomizeProblemDetails` переписывал в `unexpected` любой ответ с исключением — исправлено в TD-04. Ответы 400 и 404, которые строит сам фреймворк, сопоставляются по-прежнему. Тест контракта сравнивает тело ProblemDetails целиком для каждого кода.
- **Имена в журнале и в OpenAPI.** Типы сценария называются одинаково в каждой папке (`Command`, `Handler`, `Request`). Поэтому имя схемы OpenAPI строится как имя папки сценария плюс имя типа (`AskQuestion` + `Request` = `AskQuestionRequest`, как сейчас), а журнал и диагностика пишут имя сценария из пространства имён, не `typeof(T).Name`. Папка сценария узнаётся в обеих сборках: `Atlas.Application.Features.…` и `Atlas.Api.Features.…` (дополнение 2).
- **Что не ломается.** Пробный прогон откатывает запись в `finally` шага конвейера, поэтому исключение откату не мешает. Адреса, которые зовут ИИ, передают `ApplicationStopping`, а не токен запроса (§60). Изменилось одно (TD-04): ожидаемые ошибки идут через `ExceptionHandlerMiddleware`, а он очищает уже выставленные заголовки ответа и добавляет `Cache-Control: no-cache,no-store`, `Pragma: no-cache`, `Expires: -1`. Тело, статус и тип содержимого прежние; заголовки ответа об ошибке в контракт не входят. (Позже, шаг 7 дополнения 2, тело ошибки сведено к четырём полям — по уточнению 4 B001.)
- **Неизменность OpenAPI.** Пути, `operationId`, коды ответов, схемы и их имена не меняются ни в одном коммите. Заголовок документа и теги — от имени сборки: в TD-01 они стали `Atlas.Api` вместо `Atlas.Service` (это не контракт). Описания (`description`, `summary`) и примеры (`example`) меняются только в коммитах комментариев (TD-05) и документации Swagger (TD-06, после утверждения B001 1.1); их разница просматривается глазами.
- **Порядок коммитов** — каждый собирается без предупреждений и проходит все тесты (кроме коммитов от 3867bdd до 00aec7e, см. «Сборки и ссылки»):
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
- **Два слоя, у каждого своё.** Атрибуты Minimal API (`[Required]`, `[StringLength]`, `[Range]`) остаются на границе (для длины вопроса — до версии 1.2, см. поправку ниже): они проверяют форму запроса и дают ограничения схемы OpenAPI там, где генератор их видит: у параметров запроса (`minimum`, `maximum`) — да; у свойства тела `[StringLength]` на позиционном параметре записи проверку делает, а `maxLength` в схему не попадает (найдено ревью Opus). Перенести атрибут на свойство — это добавить `maxLength` в контракт, то есть новая версия спеки; до версии 1.2 длина вопроса проверялась, но в описании не называлась. **Поправка (B001 1.2, §105): длина, заданная настройкой, проверяется валидатором, а не атрибутом.** Предел длины вопроса — настройка `Atlas:Questions:MaxLength`; `[StringLength]` с числом в коде уходит, `maxLength` в схему пишет преобразователь схемы из той же настройки. Валидаторы держат правила команды: длина вопроса по настройке, вопрос не пуст после очистки текста, номер следующего вопроса от 1 до 3. Правила, которым нужна база (знания нет, позади ничего нет), остаются в обработчиках.
- **Валидатор не ходит в базу и во внешние системы:** проверка — чистая функция команды.

## Дополнение 2 — адреса в `Atlas.Api`, Application без ASP.NET Core (§104)

**[Р, §104]** Адреса API лежат в `Atlas.Api`, папки повторяют сценарии `Atlas.Application` (`Api/Features/Questions/AskQuestion/Endpoint.cs`); `Atlas.Application` от ASP.NET Core не зависит.

Остальное — предложения ассистента (Fable, 9 декабря); действуют по §98, автор может отменить. Контракт API не меняется: `openapi/v1.json` — пути, `operationId`, коды, схемы и их имена — те же в каждом коммите.

**1. Что переезжает в `Atlas.Api`.** Правило: всё, что знает HTTP, живёт в `Atlas.Api`.

| Что | Откуда (Application) | Куда (Api) | Почему |
|---|---|---|---|
| `Endpoint.cs`, девять | `Features/<Фича>/<Сценарий>/` | `Features/<Фича>/<Сценарий>/` | решение автора |
| `Request.cs`, два | там же | рядом с адресом | это тело HTTP-запроса; его атрибуты читает генератор проверки, а он видит только свою сборку |
| `IEndpoint`, `EndpointRegistration`, `ProblemResponses` | `Common/Endpoints` | `Platform/Endpoints`, все `internal` | нужны только адресам |
| `WriteModeExtensions` (`mode.Request(dry)`) | `Common/Pipeline` | `Platform/Endpoints` | так адрес просит пробный прогон; сам `WriteMode` остаётся в Application |
| `AddValidation()`, пространства перехватчиков | `ApplicationSetup`, `.csproj` | `Platform/Setup.cs`; перехватчики даёт `Microsoft.NET.Sdk.Web` | генератор описывает адреса своей сборки |
| `Problems` (`CustomizeProblemDetails`), `ProblemTable`, `ProblemInfo` | `Common/Errors` | `Platform/Errors`, все `internal`; туда же `AtlasExceptionHandler` | пункт 4 |
| Реализация `ITrailStore` на сессии, `AddHttpContextAccessor()` | `Features/Travel/TrailStore.cs` | `Features/Travel/SessionTrailStore.cs` | сессия — ASP.NET Core; общее фичи лежит в папке фичи |

Остаётся в Application: `Command.cs`, `Query.cs`, `Handler.cs`, `Validator.cs`; ответы (`QuestionView`, `Arrival`…); `ITrailStore` и чистое про след — предел длины `ITrailStore.MaxLength` и `TrailView.Of(след)` вместо `TrailStore.View`; `WriteMode`; исключения и `ProblemCode`; конвейер; `ScenarioName`. Предел длины вопроса переезжает из `QuestionAnswering.MaxQuestion` в `AskQuestion.Command.MaxQuestionLength`: им пользуются валидатор, обработчик и атрибут `Request` в Api.

Раскладка `Atlas.Api`:

```
Atlas.Api/
  Program.cs
  Features/
    Questions/
      AskQuestion/        Endpoint.cs, Request.cs
      AskNextQuestion/    Endpoint.cs
      GetQuestion/        Endpoint.cs
      ListQuestions/      Endpoint.cs
    Sky/GetSky/           Endpoint.cs
    Stars/GetKnowledge/   Endpoint.cs
    Travel/
      FlyTo/              Endpoint.cs, Request.cs
      GetTrail/  GoBack/  Endpoint.cs
      SessionTrailStore.cs
  Platform/
    Setup.cs              AddAtlasPlatform
    Endpoints/            IEndpoint, EndpointRegistration, ProblemResponses, WriteModeExtensions
    Errors/               AtlasExceptionHandler, Problems, ProblemTable, ProblemInfo
    IXmlDocs.cs, XmlDocs.cs, XmlDocsOperationTransformer.cs   (не трогаются)
```

Пространство имён адреса — `Atlas.Api.Features.<Фича>.<Сценарий>`; команду он берёт через `using Atlas.Application.Features.<Фича>.<Сценарий>;`. В папке сценария в Api — только `Endpoint.cs` и `Request.cs`. `.csproj` Application теряет `FrameworkReference Microsoft.AspNetCore.App`, неявные `using` веба и `InterceptorsNamespaces`; пакеты `Microsoft.Extensions.*` (журнал с его генератором, DI) приходят через EF Core и MediatR; явная ссылка на них даёт NU1510, поэтому явно назван только `Microsoft.Extensions.Options.ConfigurationExtensions` в Infrastructure.

**2. Видимость: `public`, не `InternalsVisibleTo`.** `Command` и `Query` каждого сценария и типы, которые они возвращают, — `public`. `ITrailStore` — тоже: его объявляет Application, реализует Api. Обработчики, валидаторы, `IQuestionAnswering`, шаги конвейера остаются `internal`. Основание — правило стандарта (§2): `public` — контракт между сборками; команду и запрос теперь отправляет другая сборка, это и есть контракт. `InternalsVisibleTo("Atlas.Api")` открыл бы хосту всё внутреннее Application, и граница перестала бы проверяться сборкой. Попутно CS1591 начинает требовать описание у команд и запросов — раньше это проверяло только ревью. `InternalsVisibleTo` остаётся только для `Atlas.Tests`.

**3. Имена схем и `operationId` не меняются.**
- `operationId` — `.WithName(nameof(AskQuestion))`: `nameof` берёт имя пространства имён сценария. В Api папка называется так же, значение то же.
- Имя схемы — `ScenarioName.Of(тип)` + имя типа (`Setup.SchemaReferenceId`). Сейчас `ScenarioName` знает только корень `Atlas.Application.Features.`; `Request` в `Atlas.Api.Features.Questions.AskQuestion` получил бы голое имя `Request`, и документ не собрался бы. Новое правило: сценарий — пятый сегмент пространства имён вида `Atlas.<Сборка>.Features.<Фича>.<Сценарий>`, в любой сборке сервиса. `ScenarioName` остаётся в `Application/Common` (им пользуется и журнал конвейера). Ответы лежат в папке фичи, не сценария, и имён не меняют.
- **Имя сценария уникально во всех фичах** (добавлено 13.12.2026 по слепой проверке GPT). `operationId` и имя схемы берутся только из имени папки сценария, без имени фичи: два сценария с одним именем в разных фичах дали бы один `operationId` и одно имя схемы. Правило держит тест архитектуры `Scenario_names_are_unique_across_features` (`Atlas.Tests/Platform/ArchitectureTests.cs`).
- Порядок путей в `v1.json` — по полному имени типа адреса; у всех девяти меняется один и тот же префикс, порядок сохраняется. Тег операций задаёт группа (`ApplicationName`), он не зависит от места типа.
- Описания: `XmlDocsOperationTransformer` читает файл комментариев той сборки, где лежит метод адреса и тип тела, — теперь `Atlas.Api.xml`. Если генератор Microsoft сам начнёт подставлять тексты для адресов своей сборки, разница в `description` и `summary` просматривается глазами и называется в сообщении коммита; структура сверяется сценарием (пункт 6).

**4. Ошибки — в одной сборке.** Application знает, *что* случилось: `AtlasException`, шесть исключений, `ProblemCode`. Api знает, *как это выглядит в HTTP*: `ProblemTable` (код → `status`, `title`, `type`), `ProblemInfo`, `AtlasExceptionHandler`, `Problems.Customize` (ошибки разбора тела и ответы фреймворка → `invalid-input`, `not-found`, `unexpected`). Раньше таблица и настройка ProblemDetails лежали в Application, а обработчик исключений — в Api; теперь правка формата ошибки трогает одну папку, `Atlas.Api/Platform/Errors`. `ProblemCode` остаётся в Application: исключение несёт код, а не статус HTTP.

**5. Находки ревью Fable (TD-12): что идёт этим же изменением.**

| Находка | Решение |
|---|---|
| Ошибки в двух сборках | сейчас, пункт 4 |
| `IQuestionReader` — прокладка с одним потребителем | сейчас: LINQ уходит в обработчик `GetQuestion`, интерфейс и класс удаляются (стандарт, §13) |
| `IQuestionAnswering.Attach(IAtlasDb db, …)` | сейчас: `QuestionAnswering` получает `IAtlasDb` через конструктор, параметр убирается; контекст на запрос один, пробный прогон не меняется |
| `Atlas.Infrastructure` ссылается на ASP.NET Core и не пользуется им | сейчас: ссылка снимается; явно назван только `Microsoft.Extensions.Options.ConfigurationExtensions`, остальное приходит через EF Core |
| Нет тестов архитектуры | сейчас, `Atlas.Tests/Platform/ArchitectureTests.cs`: Domain, Application и Infrastructure не ссылаются на `Microsoft.AspNetCore.*`; обработчик запроса не берёт `IAtlasDb` и `IWriteTransactions`; файл сценария не называет чужую папку сценария (чужая фича — только типы её папки); у каждого адреса в Api есть папка сценария в Application с тем же путём. Библиотека для этого не ставится: отражение и чтение исходников, как в `StyleTests` |
| В теле ошибки есть `errors` и `traceId`, а B001 (уточнение 4) говорит «без дополнительных полей» | сейчас, последним отдельным коммитом: это единственная правка поведения. `v1.json` не меняется — в схеме `ProblemDetails` этих полей и нет. Небо их не читает (проверено по `src/sky/src`). Отдельный коммит легко отменить |
| `StyleTests` пропускает многострочное тело-выражение | ждёт, вместе с TD-15: надёжная проверка — по синтаксическому дереву, а это новый пакет в тестах и отдельное решение. Два известных пропуска (`QuestionAnswering.View`, `Problems.AddAtlasProblems`) правятся руками сейчас — эти файлы всё равно открыты |

Ждут как прежде: TD-11 (длинные методы), TD-13 (`migrate` за интерфейсами), TD-14 (запросы в цикле), TD-15 (заголовки и коды ошибок фреймворка).

**6. Порядок коммитов.** Каждый собирается без предупреждений, проходит все тесты на пересозданной `atlas_test` и оставляет `v1.json` прежним.

1. Чистка внутри Application: без `IQuestionReader`; `QuestionAnswering` с `IAtlasDb` в конструкторе; два тела-выражения — блоками; тесты архитектуры, которые уже верны (вход запросов в базу, чужие папки сценариев).
2. Подготовка контракта: `Command` и `Query` — `public`; `ITrailStore` — `public` с `MaxLength`; `TrailView.Of`; `Command.MaxQuestionLength`; `ScenarioName` узнаёт обе сборки (с модульным тестом).
3. Ошибки — в `Atlas.Api/Platform/Errors`.
4. След в сессии — `Atlas.Api/Features/Travel/SessionTrailStore.cs`.
5. Адреса, `Request.cs`, `IEndpoint`, `AddValidation()` — в `Atlas.Api`; Application без `FrameworkReference`; тесты архитектуры про ASP.NET Core и про зеркало папок. Одним коммитом: генератор проверки должен видеть адреса и `AddValidation()` вместе.
6. Infrastructure без ASP.NET Core.
7. Тело ошибки без `errors` и `traceId`; `ProblemBodyTests` ждут ровно четыре поля.
8. Документы: реестр долга, план B001 («Отступления»), навык `backend`, `CLAUDE.md`, английские версии этого ADR и стандарта.

Проверка после каждого: `dotnet build src/Atlas.slnx` — 0 предупреждений; все тесты; `v1.json` — как ниже; `migrate --compare` — различий нет. Ревью — по статье 18 и §99.

Что доказывает каждая проверка `v1.json` (уточнено 13.12.2026 по слепой проверке GPT). Сборка пишет `src/Atlas.Api/openapi/v1.json` заново. `ContractTests` сравнивают то, что отдаёт сервис, с этим файлом, — то есть с выводом той же сборки: тест доказывает, что файл в рабочем дереве пересобран, а не что контракт прежний. `git diff --exit-code src/Atlas.Api/openapi/v1.json` сравнивает с индексом: после `git add` или коммита изменённого файла он пуст. Настоящая защита — сравнить свежесобранный `v1.json` с версией родительского коммита: до коммита `git diff HEAD -- src/Atlas.Api/openapi/v1.json` (или `git show HEAD:src/Atlas.Api/openapi/v1.json` и сравнение), после — `git diff HEAD~1 -- src/Atlas.Api/openapi/v1.json`; разница должна быть пустой (в коммите 5 допустима только разница описаний, если она появится), и ревью её смотрит.

**Что не ломается.** Пробный прогон и `ForceDry`: `WriteMode` и `DryRunBehavior` остаются в Application, адрес по-прежнему пишет `dry` в `WriteMode` до отправки команды. Адреса с ИИ по-прежнему передают `ApplicationStopping` (§60). Порядок шагов конвейера и два слоя проверки входа (дополнение 1) прежние: атрибуты — на `Request` и параметрах адреса в Api, валидаторы — рядом с командой в Application.

## Дополнение 3 — сценарий одним файлом (§141)

Автор (§141): «Command, Query, Validator и их Handler можно писать в одном файле я же говорил что это исключение» — исключение названо им ещё в §85 и потерялось при §97. Сильнее текста выше: в `Atlas.Application` команда или запрос, валидатор, обработчик, ответ и вспомогательные записи сценария **могут** лежать в одном файле `Command.cs` или `Query.cs`; всё остальное — тип на файл; адрес и тело запроса остаются в `Atlas.Api`. Разрешение, не требование: готовые сценарии не переписываются. Тест архитектуры узнаёт папку сценария по `Command.cs`, `Query.cs` или `Endpoint.cs` — с файлом сценария под этими именами он не меняется.

**Позже (§142, TD-30, 13.12.2026).** Автор велел переделать готовые сценарии: так разложены все десять. Новый сценарий раскладывается так же — выбор ассистента (§41), автор может отменить. Ответ, названный в контракте API (`QuestionSummary`, `SkySnapshot`, `ConstellationInfo`), остаётся в папке фичи: пространство имён папки сценария добавило бы её имя к имени схемы OpenAPI.

## От чего отказались

- ~~Адреса в `Atlas.Api`, обработчики в `Atlas.Application`~~ — отказ снят: автор выбрал именно это (§104, дополнение 2).
- `InternalsVisibleTo("Atlas.Api")` вместо `public` у команд и запросов: открыл бы хосту обработчики, валидаторы и службы срезов, а граница сборок перестала бы что-либо проверять (дополнение 2).
- След в сессии — в `Atlas.Infrastructure`: тогда Infrastructure тянула бы ASP.NET Core ради одного класса.
- Application без EF Core, только свои репозитории: репозиторий на каждую сущность ради одного разработчика — церемония. LINQ по `DbSet` за интерфейсом контекста даёт ту же границу. Принятая цена (записано 13.12.2026 по слепой проверке GPT): обработчики через `IAtlasDb` зависят от смысла EF Core — `DbSet`, отслеживание изменений, перевод LINQ в SQL; заменить хранилище, не трогая обработчики, нельзя. Другой путь показывает `ISubmissionReader` — порт на одну операцию. Пересмотреть, когда появится второе хранилище или понадобится проверять обработчики без PostgreSQL.
- Сущности черновика в Domain: перезаливаемый слой и служебное представление `name_lookup` — не предметная область автора.
- Отдельная сборка `Atlas.Contracts` для типов ответа: ответы принадлежат срезам (стандарт кода, §3), а второго клиента на .NET нет.
- Закрепить в OpenAPI старое имя `Atlas.Service`: оно уже принадлежит пробе, а заголовок и теги — не контракт.

## Следствия

- Новое правило видно на сборке: Domain не может сослаться на EF Core, Application — на Npgsql и на Infrastructure.
- Файлов больше: сценарий из одного файла становится папкой из трёх–пяти. Это цена, которую выбрал автор.
- `Atlas.Application` и `Atlas.Infrastructure` не знают ASP.NET Core **[Р, §104]**; это держит сборка и тест архитектуры. Цена: сценарий лежит в двух сборках — в папках с одним и тем же путём.
- Вместе с TD-01 правятся: `.claude/launch.json` (конфигурации `product*` смотрят в `src/Atlas.Api`, записанные ответы — `src/Atlas.Tests/replay`), `src/sky/package.json` (путь к описанию OpenAPI — сессия неба), `CLAUDE.md` и навык `db-design` (запуск `migrate`), стандарт кода сервиса (версия 0.3).

## Когда пересматривать

- Появился второй клиент на .NET или второй хост — тогда отдельная сборка контрактов.
- Fable или GPT при проверке находят ошибку в устройстве — правка этого ADR.
