# ADR 0008 — сервис делится на четыре сборки; сценарий — папка, тип — файл; свои службы за интерфейсами; ошибки — исключения

- **Статус:** принят. Направление — решение автора (§96, §97). Устройство написал Opus вместо Fable: у Fable кончился лимит. **Ждёт ревью Fable** и слепой проверки GPT (статья 18): дневной лимит проверок исчерпан, проверка отложена.
- **Дата:** 9 декабря 2026
- **Основание:** обсуждение 2, §96–97; реестр технического долга [`../tech-debt.ru.md`](../tech-debt.ru.md), пункты TD-01–TD-08
- **Английская версия:** [`0008-backend-assemblies-and-style.en.md`](0008-backend-assemblies-and-style.en.md)
- **Заменяет:** предложения ассистента в [ADR 0001](0001-backend-application-shape.ru.md) «один запускаемый проект» и «Clean Architecture с четырьмя проектами — отклонено»

## Контекст

Посмотрев код сервиса B001 (3,5 тысячи строк, один проект `Atlas.Service`), автор написал: всё в одной сборке плохо при расширении, комментариев мало, использования DI не видно, Swagger нет (§96). Затем автор решил делать структурный и стилистический рефакторинг (§97). Поведение сервиса и контракт API не меняются, поэтому новая спека не пишется.

## Решение

**[Р, §97]**
- Четыре сборки: `Atlas.Domain` (сущности, правила), `Atlas.Application` (сценарии по фичам, MediatR), `Atlas.Infrastructure` (EF Core, миграции, ИИ), `Atlas.Api` (адреса, хост). Тесты отдельно.
- Сценарий — папка, в ней тип на файл: `Features/Questions/AskQuestion/` — `Command.cs`, `Handler.cs`, `Endpoint.cs`, `Request.cs`. Новый класс заводится, только когда без него нельзя, и лежит в папке по своей ответственности.
- У своих служб есть интерфейсы, всё приходит через конструктор. `new` служб в коде нет. `static` — только для чистых утилит без зависимостей.
- Ошибки — исключения и один общий обработчик, который превращает их в ProblemDetails. Это заменяет `Result<T>` и `Failure`.

**[Р, §96]** Комментариев больше. Есть страница Swagger. Использование MediatR видно из кода.

**Остаются:** срезы по фичам (§63) — внутри `Atlas.Application`; MediatR `[12.5.0]` ([ADR 0005](0005-mediator-library-license.ru.md)); EF Core ([ADR 0003](0003-data-access-ef-core.ru.md)); два входа в базу ([ADR 0002](0002-mediator-and-cqrs.ru.md)).

## Предложения ассистента

**Сборки и ссылки.** Папки `src/Atlas.Domain`, `src/Atlas.Application`, `src/Atlas.Infrastructure`, `src/Atlas.Api`, `src/Atlas.Tests`.

| Сборка | Ссылается на | Что внутри |
|---|---|---|
| `Atlas.Domain` | ни на что своё, без пакетов | сущности, коды (`Codes/`), чистые правила: `Reconciling/ReconciliationRule`, `NameScore` и подобные |
| `Atlas.Application` | Domain; пакеты `MediatR [12.5.0]`, `Microsoft.EntityFrameworkCore` (без поставщика); `FrameworkReference Microsoft.AspNetCore.App` | `Features/<Фича>/<Сценарий>/`; общее фичи — в её папке (`Features/Questions/QuestionView.cs`); `Common/` — метки команд и запросов, шаги конвейера, исключения, `IEndpoint`, очистка текста; интерфейсы того, что реализует Infrastructure |
| `Atlas.Infrastructure` | Application, Domain; EF Core с Npgsql | `Persistence/` — два `DbContext`, конфигурации, миграции, команда `migrate`, пробный прогон; `Readers/` — чтение на SQL PostgreSQL; `Ai/` — `claude -p` и `replay` |
| `Atlas.Api` | Application, Infrastructure | `Program.cs`, сборка служб, обработчик исключений, Swagger, `wwwroot`, `openapi/v1.json`, `Atlas.Api.http`, `appsettings*.json` |
| `Atlas.Tests` | все четыре | сценарии через `WebApplicationFactory<Program>`, модульные тесты |

- **Запускаемый проект называется `Atlas.Api`.** Имя `Atlas.Service` остаётся у пробы 017 (`prototype/service/Atlas.Service`), путаницы двух проектов с одним именем больше нет. Разделы настроек (`Atlas:Db`, `Atlas:Ai`, `Atlas__…`) не меняются. В `.claude/launch.json` меняется только папка запуска.
- **Адрес лежит рядом с обработчиком** — в `Atlas.Application`, как в примере автора. За это Application ссылается на ASP.NET Core как на часть платформы. Иначе сценарий разъехался бы по двум сборкам, а это то, от чего защищает срез. `Atlas.Api` адресов не пишет: только хост и сквозные вещи.
- **База из Application.** Обработчики видят интерфейсы `IAtlasDb` (пишущий вход: `DbSet` слоя автора, `SaveChangesAsync`) и `IAtlasReadDb` (читающий: те же `DbSet` и черновик). Их реализуют `AtlasDbContext` и `AtlasReadDbContext` из Infrastructure. Запрос LINQ по `DbSet` остаётся в обработчике. Репозиториев на каждую сущность нет: EF Core и так репозиторий.
- **SQL PostgreSQL — только в Infrastructure.** Всё, что пишет SQL руками (сверка имён, чтение знания и неба, `draft.first_ways`, замки `pg_advisory_xact_lock`), уходит в `Infrastructure/Readers` за интерфейсами из Application: `INameMatcher`, `IKnowledgeReader`, `IQuestionReader`, `ISkyReader`. Замок и транзакция записи — `IWriteTransactions.BeginAsync()`, он возвращает транзакцию с `LockAsync(вид, номер)` и `CommitAsync()`. В пробном прогоне фиксации нет, как сейчас (стандарт кода, §7).
- **Интерфейсы получают:** `IAiGateway`, `IQuestionAnswering` (ответ ИИ, сверка, запись маршрута — сейчас `new QuestionAnswering(...)` и `static`-помощники), `INameReconciler`, читатели выше, `ITrailStore`, `IWriteTransactions`. Чистые утилиты остаются `static`: `HumanText.Clean`, `RoutePrompt`, `RouteAnswerParser`, `ReconciliationRule`. Время — `TimeProvider`.
- **Исключения** лежат в `Application/Common/Errors`. Базовое `AtlasException(ProblemCode, detail)` и по одному на код: `InvalidInputException` (400 `invalid-input`), `NotFoundException` (404 `not-found`), `NothingBehindException` (409 `nothing-behind`), `AiBadAnswerException` (502 `ai-bad-answer`), `AiUnavailableException` (502 `ai-unavailable`), `AiTimeoutException` (504 `ai-timeout`). Бросает их тот, кто знает причину: обработчик или шлюз ИИ. В `Atlas.Api` один `IExceptionHandler` превращает их в ProblemDetails с тем же `type` и `detail`; любое другое исключение — 500 `unexpected` без подробностей наружу. Обработчики возвращают ответ, а не `Result<T>`. Ожидаемый исход, который не ошибка (например, `firstVisit = false`), остаётся значением в ответе.
- **Что не ломается.** Пробный прогон откатывает запись в `finally` шага конвейера, поэтому исключение откату не мешает. Адреса, которые зовут ИИ, по-прежнему передают `ApplicationStopping`, а не токен запроса: ответ пишется, даже если клиент ушёл (§60). Описание OpenAPI собирается при сборке из `Atlas.Api`, и файл `openapi/v1.json` должен совпасть с нынешним.
- **Порядок коммитов** — каждый собирается без предупреждений и проходит все тесты:
  1. TD-01: четыре сборки, файлы разнесены, логика не тронута (временно остаются `Result<T>` и вложенные типы);
  2. TD-02: папка на сценарий, тип на файл;
  3. TD-03: интерфейсы и DI, SQL уходит в `Infrastructure/Readers`;
  4. TD-04: исключения вместо `Result<T>`;
  5. TD-05 и TD-07: комментарии, пояснение к меткам MediatR; TD-06: страница Swagger UI над тем же `/openapi/v1.json`.

  После каждого: `dotnet build` без предупреждений; все тесты на пересозданной `atlas_test`; `openapi/v1.json` не изменился (`git diff` пуст); `migrate --compare` — различий нет. Ответы `.http` сверяет тест контракта. Слепая проверка GPT по каждому коммиту — когда вернётся лимит.
- **Миграции** переезжают в `Infrastructure/Persistence/Migrations`. Номера миграций не меняются, история в базе их узнаёт. `src/tools/add-migration.cs` указывает `--project Atlas.Infrastructure --startup-project Atlas.Api`. Команда `migrate` запускается так же — из папки `Atlas.Api`.

## От чего отказались

- Адреса в `Atlas.Api`, обработчики в `Atlas.Application`: один сценарий в двух сборках, а автор держит адрес рядом с обработчиком.
- Application без EF Core, только свои репозитории: репозиторий на каждую сущность ради одного разработчика — церемония. LINQ по `DbSet` за интерфейсом контекста даёт ту же границу.
- Отдельная сборка `Atlas.Contracts` для типов ответа: ответы принадлежат срезам (стандарт кода, §3), а второго клиента на .NET нет.
- Перенос проекта пробы 017 под новое имя: проба одноразовая и не трогается.

## Следствия

- Новое правило видно на сборке: Domain не может сослаться на EF Core, Application — на Npgsql.
- Файлов больше: сценарий из одного файла становится папкой из трёх–пяти. Это цена, которую выбрал автор.
- `Atlas.Application` знает ASP.NET Core — отступление от «чистой» схемы ради целого среза. Оно записано здесь, а не сделано молча.
- Стандарт кода сервиса меняется под эту раскладку (версия 0.3): разделы 2–6, правило комментариев (TD-05) и стиль (TD-08).

## Когда пересматривать

- Появился второй клиент на .NET или второй хост — тогда отдельная сборка контрактов или адреса в хосте.
- Application понадобился без веба (фоновая обработка, консоль) — тогда адреса уходят в `Atlas.Api`.
- Fable или GPT при проверке находят ошибку в устройстве — правка этого ADR.
