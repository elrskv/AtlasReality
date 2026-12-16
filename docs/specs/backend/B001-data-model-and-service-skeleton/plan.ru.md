# План спеки B001 — модель данных и скелет сервиса

- **Спека:** [`../B001-data-model-and-service-skeleton.ru.md`](../B001-data-model-and-service-skeleton.ru.md), версия 1.0
- **Дата:** 9 декабря 2026
- **Состояние:** согласован с автором 9 декабря 2026 («Да, начинай», обсуждение 2, §81)

План отвечает на вопрос «как». Поведение описано в спеке и здесь не повторяется. Всё ниже — выбор ассистента (§41), автор может отменить любой пункт.

## Опора

- [ADR 0001](../../../adr/0001-backend-application-shape.ru.md)–[0005](../../../adr/0005-mediator-library-license.ru.md), [стандарт кода сервиса](../../../code-design/backend.ru.md), [стандарт базы](../../../db-design/standards.ru.md).
- Конституция: статьи 13–14 (данные, два слоя), 20, 25 (тесты на копии), 27 (код пробы не переносится).
- Новых ADR план не требовал: всё ниже укладывалось в принятые решения и стандарты.
- **После реализации сервис переложен по [ADR 0008](../../../adr/0008-backend-assemblies-and-style.ru.md) (рефакторинг 9 декабря, §96–97, §101, §104):** вместо одного проекта `src/Atlas.Service` — `src/Atlas.Domain`, `Atlas.Application`, `Atlas.Infrastructure`, `Atlas.Api` и `Atlas.Tests`; запускаемый проект и `migrate` — `src/Atlas.Api`, описание OpenAPI — `src/Atlas.Api/openapi/v1.json`; проверка входа — ещё и FluentValidation 12.2.0 (дополнение 1 к ADR 0008). Пути `src/Atlas.Service/...` ниже и в задачах — история реализации; где что лежит теперь — таблица сборок ADR 0008. Поведение и контракт не менялись.

## Что меняется

| Где | Что | Критерии |
|---|---|---|
| `src/Atlas.slnx`, `Directory.Build.props`, `Directory.Packages.props`, `.editorconfig` | Решение, `net11.0`, nullable, предупреждения как ошибки, версии пакетов в одном месте | 1 |
| `src/Atlas.Service/Program.cs` | Сборка приложения; режим `migrate` — отдельная команда для схемы | 1, 5–7 |
| `src/Atlas.Service/Platform/` | `IEndpoint` и `MapEndpoints()`, `ICommand`/`IQuery`, шаг журнала, шаг пробного прогона, ответы об ошибках, настройки | 8, 13, 14 |
| `src/Atlas.Service/Data/` | `AtlasDbContext`, `AtlasReadDbContext`, настройки сущностей, читаемые таблицы черновика, миграции, команда `migrate` со сверкой схемы | 5–7 |
| `src/Atlas.Service/Domain/` | Сущности слоя автора; правило сверки названий | 9, 15 |
| `src/Atlas.Service/Ai/` | `IAiGateway`, вызов `claude -p`, режим `replay`, текст запроса `product-1`, строгий разбор ответа | 9, 12, 13 |
| `src/Atlas.Service/Features/Questions/` | `AskQuestion`, `AskNextQuestion`, `ListQuestions`, `GetQuestion` | 9, 12, 13 |
| `src/Atlas.Service/Features/Knowledge/` | `GetKnowledge` | 10 |
| `src/Atlas.Service/Features/Sky/` | `GetSky` | 9 |
| `src/Atlas.Service/Features/Trail/` | `GetTrail`, `FlyTo`, `GoBack`; след в сессии | 11 |
| `src/Atlas.Service/openapi/v1.json` | Описание OpenAPI, собирается при сборке и лежит в git — по нему небо строит типы (просьба сессии фронтенда) | 8 |
| `src/Atlas.Service/Atlas.Service.http` | Запрос к каждому из девяти адресов, обычный и пробный | 8–11 |
| `src/Atlas.Service.Tests/` | Тесты сценариев и правила сверки; записанные ответы ИИ | 2, 3, 12–15 |
| `src/tools/` | Сценарии копий базы: эталон копий, копия пробы, тестовая база, репетиция миграции | 3–5 |
| `prototype/service/Atlas.Service/appsettings.json` | Проба смотрит в `atlas_proto` — единственная правка кода пробы | 4 |
| `.claude/launch.json` | `product` (5090), `product-test` (5091, пробный прогон, ИИ из файлов), `product-test-ai` (5092, пробный прогон, настоящий ИИ); все на `127.0.0.1` | 8–11 |

Пакеты (версии проверены в NuGet 9 декабря): MediatR `[12.5.0]`; EF Core 11.0.x; Npgsql.EntityFrameworkCore.PostgreSQL 11.0.0; EFCore.NamingConventions 11.0.0; Microsoft.AspNetCore.OpenApi 11.0.x и Microsoft.Extensions.ApiDescription.Server — описание при сборке; xunit.v3 и Microsoft.AspNetCore.Mvc.Testing 11.0.x — тесты.

## Данные

**Базы.** Все в службе Windows PostgreSQL 19 на `127.0.0.1:5433` (с 9 декабря, ADR 0007; уточнение 10 спеки называет контейнер `atlas-pg-probe` — база переехала, поведение то же), пароль — из `data\pg\postgres-password.txt`.

| База | Что в ней | Кто пишет |
|---|---|---|
| `atlas_probe` | Рабочая: слой автора и черновик. Не переименовывается | Только продукт, после переезда пробы |
| `atlas_seed` | Схемы `atlas` и `draft`, снятые с рабочей до миграций. Ни к кому не подключена — образец для остальных копий | Никто |
| `atlas_proto` | Копия пробы: `create database … template atlas_seed` | Сервис пробы 017 |
| `atlas_test` | Тестовая: из `atlas_seed` тем же способом, пересоздаётся перед прогоном тестов | Только тесты |
| `atlas_rehearsal` | Репетиция миграции: из `atlas_seed`, удаляется после | Команда `migrate` |

Копия через шаблон — это копирование файлов базы, без разбора и загрузки; черновик весит около 10 ГБ, место на диске C есть (свободно 120 ГБ). `atlas_seed` делается один раз выгрузкой `pg_dump -n atlas -n draft` и загрузкой; схемы проб в копии не идут.

**Порядок со слоем автора:**

1. Копия слоя автора (`backup.ps1 -Scope author`), проверка `verify.ps1`.
2. `atlas_seed` из рабочей базы; `atlas_proto` из неё; сервис пробы переключается на `atlas_proto` и проверяется (критерий 4). С этой минуты в рабочий слой пишет только продукт.
3. Репетиция: `atlas_rehearsal` из `atlas_seed`, на ней `migrate`; затем база удаляется.
4. Свежая копия слоя автора и проверка, затем `migrate` на рабочей базе (критерии 5, 6).

**Модель EF Core.** Тринадцать таблиц `atlas` — сущности в `Domain/`, настройки в `Data/Configurations/`, по файлу на сущность. Коды — `enum` с `HasConversion<string>` и ограничением `check`. Комментарии — `HasComment`, тексты из нынешней схемы. Ключи — `UseIdentityAlwaysColumn`. Частичные индексы — `HasFilter`. Функция `atlas.norm` и представление `atlas.name_lookup` — SQL в миграции. Шесть семейств связей — `HasData`. Таблицы черновика, которые читает продукт (`draft.article`, `draft.name`, `draft.candidate`, `draft.kind`, `draft.area`, `draft.large_area`, `draft.area_tie`) и функция `draft.first_ways`, — в читающем контексте, `ExcludeFromMigrations`.

**Миграции.**

- `0001_Baseline` — схема `atlas` с именами по стандарту базы (`pk_`, `fk_`, `ix_`, `ck_`). На пустой базе создаёт всё.
- `0002_FictionalKind` — ограничение `ck_knowledge_kind` с десятым видом `fictional`.

**Команда `migrate`** — режим самого сервиса (`Atlas.Service migrate --database <имя>`), а не шаг запуска. Имя базы называется явно, без значения по умолчанию.

1. Ставит `lock_timeout = 5s`, печатает число строк в каждой таблице `atlas` и SQL того, что собирается сделать.
2. Если схема `atlas` есть, а истории миграций нет, — **принятие**. Одна транзакция: переименовать ограничения и индексы по стандарту (`alter … rename`, строки не трогаются); сравнить схему с тем, что создаёт `0001_Baseline`; совпало — записать `0001` в `atlas.ef_migrations_history` и зафиксировать; не совпало — откат и список различий.
3. Остальные миграции — обычным порядком EF Core.
4. Снова печатает число строк: таблица «было — стало» (критерий 5).

**Сверка схемы** (`migrate --compare`, критерий 7): создаёт временную базу, кладёт туда структуру `draft` без строк (её требует представление), применяет миграции и сравнивает с `atlas` названной базы по каталогу: таблицы, столбцы, типы, значения по умолчанию, ограничения, индексы, комментарии, функция и представление. Печатает различия или «различий нет».

**Посещение.** Проверка «строки ещё нет» и вставка — в обработчике `FlyTo`, через контекст записи; после переезда пробы второго пишущего нет (уточнение 11 спеки).

## Адреса и договорённости

- Девять адресов — по таблице спеки; каждый — один файл среза с `IEndpoint`. Ответы — `TypedResults`, из них строится описание OpenAPI.
- **Вопрос.** Обработчик: проверить вход → вызвать ИИ → разобрать ответ → сверить названия → одна запись: `generation`, `question`, `route_step`, `reconciliation`, три следующих вопроса строками `question` с `parent_id` и пустым `asked_at`. Адрес передаёт посреднику маркер остановки приложения, а не маркер запроса: клиент ушёл — ответ всё равно записывается (§60).
- **Следующий вопрос.** Предложенный, но ещё не заданный — дописывается ответом и маршрутом в ту же строку; уже заданный — новый вопрос с тем же текстом (уточнение 6).
- **Знание.** Вид — из `draft.kind`, если в `atlas.knowledge.kind` пусто. Большие области — `draft.area` и `draft.large_area`; области-знания — `draft.area_tie`, первые четыре. Мера общности — число строк `draft.candidate` к знанию. Первые пути — `draft.first_ways(знание, 12)`; если карточка написана, первыми идут её связи с семейством и видом. Пути в тумане — остальные кандидаты.
- **Небо.** Заданные вопросы с маршрутами, все посещённые знания; у звезды — название, вид, большая область, мера общности, посещение; где автор стоит — из следа сессии.
- **След.** Сессия ASP.NET Core поверх `IDistributedCache` в памяти; cookie `.atlas.session`, `SameSite=Lax`, путь `/`, без `Secure` (небо ходит через тот же адрес или прокси Vite — CORS не нужен). В сессии — стек звёзд; «назад» снимает верхнюю. «Назад» при пустом следе — 409, `type` `nothing-behind`. Пробный прогон откатывает только транзакцию базы: перелёт и «назад» при `dry=true` двигают след в сессии, как обычно.
- **Пробный прогон.** `dry=true` у пишущих адресов кладёт отметку в состояние запроса; `Atlas:ForceDry=true` ставит её всегда. Перехватчик `SaveChanges` при отметке открывает транзакцию прямо перед записью, шаг конвейера после обработчика её откатывает. Транзакция не держится, пока отвечает ИИ (стандарт кода, раздел 7).
- **Ошибки.** `ProblemDetails`: `type` — код (`ai-timeout` → 504, `ai-bad-answer` и `ai-unavailable` → 502, `not-found` → 404, `invalid-input` → 400, `nothing-behind` → 409, прочее → 500), `detail` — текст по-русски.
- **Коды и даты в ответах.** Вид знания — код как в ограничении `atlas.knowledge.kind` (`person`, `place`, `work`, `organization`, `event`, `natural_object`, `artifact`, `concept`, `overview`, `fictional`), нет вида — `null`. Семейство связи — `atlas.link_family.code` (`kinship_dispute` и др.), большая область — `draft.large_area.code`. Даты — `timestamptz` в UTC, в JSON с поясом (`Z`). Поля «посещено» в `GET /api/knowledge/{id}` нет: посещение небо берёт из `/api/sky` и ответа перелёта (вопросы сессии неба, 9 декабря).
- **Настройки** — типизированные, проверяются при старте: `Atlas:Db`, `Atlas:Ai` (режим `cli`/`replay`, команда, модель `sonnet`, 180 с, папка записанных ответов), `Atlas:ForceDry`. Строка подключения без пароля в git; пароль — из файла.

## ИИ

- Один вызов на вопрос: `claude -p`, модель Sonnet явно. Команду сервис находит сам там, где её ставит приложение Claude, или берёт из `Atlas:Ai:Command`.
- Текст запроса пишется заново: по-английски, ответ — по-русски, строгий JSON: ответ, маршрут (название и «почему» на шаг), три следующих вопроса. Версия `product-1`.
- В `atlas.generation`: `purpose = route`, модель, версия запроса, длительность, сырой ответ. Неверная форма — ошибка `ai-bad-answer`, в базе ничего.
- `replay`: ответы из файлов, выбор — по тексту вопроса; для тестов — свои файлы в `src/Atlas.Service.Tests/replay/`.

## Проверка

| Критерий | Чем |
|---|---|
| 1 | `dotnet build src/Atlas.slnx` |
| 2, 3 | `dotnet test`: тестовая база называется в выводе; настройка с `atlas_probe` — тест-охранник падает до первого запроса |
| 4 | Сервис пробы на 5080 после переключения: небо открывается, перелёт; число строк `atlas.visit` в `atlas_proto` и в `atlas_probe` до и после |
| 5 | Вывод `migrate` «было — стало»; `verify.ps1` на обеих копиях |
| 6 | Запрос к `atlas.ef_migrations_history` и `pg_get_constraintdef` (в pgAdmin — то же) |
| 7 | `migrate --compare --database atlas_probe` печатает «различий нет» |
| 8 | `/openapi/v1.json` и файл `.http` |
| 9–11 | Файл `.http` на `product`; те же сценарии — тесты на `atlas_test` |
| 12–15 | Тесты: отмена клиента на середине ответа ИИ; испорченный записанный ответ; `dry=true` и `ForceDry` с подсчётом строк; правило сверки — по тесту на исход, названия подобраны из настоящего черновика |
| 16 | Агент `spec-reviewer` |

Изоляция тестов: тесты идут по одному; перед каждым запоминается наибольший номер строки в каждой таблице `atlas`, после — всё новее удаляется в порядке ключей. Строки, бывшие в копии, тесты не меняют. Это вместо отката транзакции из стандарта: запросы идут по HTTP в поднятый сервис, и общей транзакции у теста и сервиса нет.

## Риски и что не проверено

- **Docker Desktop не запускается из сессии ассистента** (9 декабря): база недоступна, живая схема не сверена с `schema.sql` пробы 010. Первая задача — сверить; если схема в базе отличается, план правится до кода.
- MediatR 12.5.0 на .NET 11 собирается (ADR 0005), шаги конвейера не проверялись — первая задача после каркаса.
- EF Core 11 и Npgsql 11 — первые версии ветки; переименование по `EFCore.NamingConventions` может дать имена, отличные от стандарта, — тогда имена задаются явно.
- Мера общности на небе — подсчёт по 45 млн кандидатов на каждую звезду; есть ли индекс по `to_id`, проверить в базе. Медленно — считать одним запросом на всё небо.
- Описание OpenAPI при сборке поднимает приложение без базы: настройки базы не должны требовать соединения при старте.
- Копия `atlas_seed` — выгрузка около 10 ГБ, время не мерилось.
- Изоляция тестов удалением строк — отступление от стандарта кода (раздел 12: откат транзакции); если план одобрен, стандарт правится тем же коммитом.

## Версия 1.2 — предел длины вопроса (уточнение 9а, критерий 8б)

Выбор ассистента по §41; спека говорит «как — в плане».

- **Где живёт настройка.** `QuestionOptions` в `Atlas.Application` (`Features/Questions/QuestionOptions.cs`): `MaxLength`, по умолчанию константа `DefaultMaxLength = 1000`, `[Range(1, 10000)]` с текстом ошибки, который называет `Atlas:Questions:MaxLength`. Проверка при запуске — генератор `[OptionsValidator]`, как у `AtlasOptions` (стандарт, раздел 10). `Atlas.Application` получает пакет `Microsoft.Extensions.Options` — он не тянет ASP.NET Core (§104). В `AtlasOptions` настройка не идёт: Application на Infrastructure не ссылается, а валидатор живёт в Application.
- **Привязка.** `Atlas.Api/Platform/Setup.cs`: `AddOptions<QuestionOptions>().Bind(секция Atlas:Questions).ValidateOnStart()`.
- **Проверка.** Валидатор `AskQuestion` берёт `IOptions<QuestionOptions>`: сначала не `null`, потом длина сырого текста (`string.Length`) — «Вопрос длиннее N знаков.», потом пустота после очистки. Обработчик чистит с тем же пределом: после проверки обрезать нечего. `Command.MaxQuestionLength` уходит.
- **Описание OpenAPI.** Атрибут `[StringLength]` у `Request` уходит, `[Required]` остаётся. Преобразователь схемы в `Atlas.Api/Features/Questions/AskQuestion/` ставит `maxLength` у свойства `question` схемы этого `Request`. Описание поля числа не называет.
- **Описание при сборке.** Генератор описания запускает `Program` под `GetDocument.Insider`; преобразователь в этом случае берёт `DefaultMaxLength`, а не настройку (признак — имя входной сборки). Так `v1.json` всегда показывает 1000. Сборка всё же запускает хост, поэтому неверное значение в среде или в локальном appsettings (например 0) роняет `dotnet build` ошибкой настройки; `v1.json` при этом не портится.
- **Тест контракта.** Фабрика тестов ставит `Atlas:Questions:MaxLength` равным значению по умолчанию поверх переменных среды; тест 8б поднимает свою фабрику с 500.
- **Стандарт и ADR.** Стандарт кода, раздел 6, и ADR 0008, дополнение 1 (ru и en): длина, заданная настройкой, проверяется валидатором, а не атрибутом.
- **Как вышло в коде (отличия от плана выше).** Пакет `Microsoft.Extensions.Options` в `Atlas.Application` не добавлен: он уже есть во фреймворке, явная ссылка даёт NU1510. Границы проверяет `IValidatableObject` в `QuestionOptions`, а не `[Range]`: генератор проверки настроек теряет текст ошибки атрибута, а ошибка должна называть `Atlas:Questions:MaxLength`. У `Request` — `[Required(AllowEmptyStrings = true)]`: простой `[Required]` отказывал строке из пробелов раньше проверки длины, и 2000 пробелов получали «Неверный запрос.» вместо «слишком длинный»; пустой и пробельный вопрос отказывает валидатор, отсутствующий — атрибут.

## Отступления от спеки

- **Тексты документации Swagger (версия 1.1, уточнение 1; TD-06).** Спека называет запасной путь: если генератор OpenAPI не берёт XML-комментарии с методов адресов в `Atlas.Application`, описания задаются `.WithSummary` и `.WithDescription` в `Endpoint.cs`. Генератор их действительно не берёт (методы адресов — `internal` в другой сборке), но выбран третий путь: преобразователь операций `XmlDocsOperationTransformer` в `Atlas.Api/Platform` читает те же XML-комментарии из файлов `.xml` рядом со сборками. Основание: §11а стандарта уже требует `<summary>`, `<param>`, `<response>` у адреса — с `.WithSummary` текст жил бы в двух местах; примеры у тела и у ответа 200 встроенные средства не задают вовсе, преобразователь нужен всё равно. Выбор технический (делегирование, §88), записан в стандарт кода, §5 и §11а; результат тот же — описания, параметры, коды и примеры из XML-комментариев, контракт не меняется. Ревью Opus; GPT не проверял.
- **Описания схем тел запросов (уточнение 1).** Спека говорит, что описания и примеры добавляются в `v1.json` коммитом TD-06. После переноса адресов в `Atlas.Api` (§104, коммит 130f078) генератор XML-комментариев Microsoft увидел `Request` и добавил описания схемам `AskQuestionRequest` и `FlyToRequest` и их свойствам. Это тоже только `description` — пути, `operationId`, коды и имена схем те же.
- **Тело ошибки (уточнение 4).** До шага 7 дополнения 2 к ADR 0008 тело ошибки несло лишние `traceId` и `errors`; с коммита f1e23ca — ровно `type`, `title`, `status`, `detail`, как в спеке. Это исправление расхождения, а не отступление.

## Версия 1.3 — как строим

- **Спека:** версия 1.3, утверждена 11 декабря 2026 (§126, коммит 9b57c4b). **Написал:** архитектор (Fable), 11 декабря. GPT не проверял.
- **Опора:** ADR 0010 с дополнениями 1–3 (дополнения сильнее текста), ADR 0009 с дополнениями 1–4, ADR 0002, 0003, 0004, 0008; стандарт сервиса §4, §6–9, §12; стандарт базы §2, §8; TD-15, TD-17–TD-21. Поведение здесь не пересказывается — уточнения 17–26 спеки.
- Решений автора в разделе нет, кроме названных спекой; всё ниже — выбор архитектора по §88, автор может отменить. Новых пакетов нет.
- **Сверка с конституцией:** статьи 13 (копия, репетиция на восстановленной копии, сверка содержимого), 14 (миграции — только `atlas`), 15 (тексты из ресурсов), 22 (стек прежний), 24 (один вызов ИИ на отправку), 25 (тесты — `atlas_test`, пишущие критерии руками — `atlas_try`), 27 — расхождений нет.

### 1. Шаги

Волны идут по порядку; **внутри волны шаги раздаются разным исполнителям — их файлы не пересекаются**. Шаг следующей волны может править файл предыдущей. Новые тесты поздних шагов — в новых файлах.

| Шаг | Волна | Что | Файлы | Критерии |
|---|---|---|---|---|
| Ш1 | 1 | Сообщения и коды ошибок (раздел 5) | `Atlas.Application/Common/Errors/*` (новые `MessageKey.cs`, `MessageKey0.cs`, `MessageKey1.cs`, `MessageKey2.cs`, `Message.cs`, `QuestionInProgressException.cs`, `SubmissionMismatchException.cs`; правка `AtlasException`, `ProblemCode` и всех исключений), `Common/Pipeline/ValidationBehavior.cs`, новый `Common/Pipeline/MessageRules.cs`, `Common/Ai/RouteAnswerParser.cs`, все `Validator.cs` и строки `throw` в обработчиках `Features/**`; `Atlas.Infrastructure/Ai/ClaudeCliGateway.cs`, `ReplayGateway.cs`; `Atlas.Api/Platform/Errors/*`, `Platform/Localization/MessageKeys.cs`, `Messages.resx`, `Platform/Network/OriginGuard.cs`, `Platform/Sky/SkyMissingStep.cs`; тесты: `Platform/MessageResourcesTests.cs`, `ValidationBehaviorTests.cs`, `Features/ProblemBodyTests.cs`, `UnexpectedErrorTests.cs` и прочие, где сверяются `title` и `detail` | 15в, 15г |
| Ш2 | 1 | Модель и миграции 3 и 4 (раздел 3) | `Atlas.Domain/Question.cs`; `Persistence/Configurations/Atlas/VisitConfiguration.cs`, `QuestionConfiguration.cs`; `Persistence/Migrations/*` (два новых файла с `Designer`, снимок); `Atlas.Tests/Data/ModelTests.cs`, `Data/Migrating/MigrationsTests.cs` | 6, 7 |
| Ш3 | 1 | Сценарии сверки содержимого и репетиции (раздел 8) | новые `src/tools/Compare-Content.ps1`, `src/tools/New-Rehearsal.ps1` | 5 |
| Ш4 | 1 | Фильтр хостов без тела | `Atlas.Api/Platform/Network/HostFilterSetup.cs`, `Atlas.Tests/Features/HostTests.cs` | 15ж |
| Ш5 | 1 | Пути звезды с карточкой (раздел 6) | `Atlas.Infrastructure/Readers/KnowledgeReader.cs`, `Atlas.Tests/Features/KnowledgeTests.cs` | 10 |
| Ш6 | 1 | Охрана тестовой базы (раздел 7) | `Atlas.Tests/Infrastructure/WorkingDatabaseGuard.cs`, `TestDatabase.cs`, `DatabaseTests.cs` | 3 |
| Ш7 | 2 (после Ш1, Ш2) | Номер отправки, срок, десятый адрес (раздел 2); затем тем же исполнителем — новые имена под замками (раздел 4) | `Atlas.Application/Features/Questions/**` (новая папка `Submissions/`, новый сценарий `GetQuestionBySubmission/`, оба обработчика и команды, `QuestionAnswering.cs`, `IQuestionAnswering.cs`, новый `QuestionProjection.cs`, `GetQuestion/Handler.cs`), `ApplicationSetup.cs`, `Common/Persistence/IWriteTransaction.cs`, новые `Common/Persistence/CommitOutcomeUnknownException.cs`, `UniqueConflictException.cs`; `Atlas.Infrastructure/Persistence/WriteTransaction.cs`, `AtlasDbContext.cs`; `Atlas.Api/Features/Questions/**` (новый `GetQuestionBySubmission/Endpoint.cs`, новый `SubmissionHeader.cs`), `Atlas.Api.http`, `openapi/v1.json`; тесты: новые `Features/SubmissionTests.cs`, `SubmissionRaceTests.cs`, `NewNameRaceTests.cs`, `Platform/SubmissionLockTests.cs`, `SubmissionFingerprintTests.cs`, заслонки в `Infrastructure/Gates/`; правка `ContractTests.cs`, `DocumentationTests.cs`, `PipelineTests.cs` | 8, 8а, 9, 15а, 15д |
| Ш8 | 2 (после Ш1, Ш2) | Посещение вставкой и очередь сессии (раздел 4) | `Atlas.Application/Features/Travel/**` (обработчики `FlyTo`, `GoBack`, новые `IVisitWriter.cs`, `ITrailLock.cs`); новый `Atlas.Infrastructure/Persistence/VisitWriter.cs`, `DataSetup.cs`; новые `Atlas.Api/Features/Travel/SessionTrailLock.cs`, `KeyedLocks.cs`, `Platform/Setup.cs`; новые тесты `Features/VisitRaceTests.cs`, `TrailRaceTests.cs` | 11, 15б, 15е |
| Ш9 | 3 | Документы: стандарт сервиса §4 (шаг конвейера отправки), §6 (ключи с типами), §9 (замок — не кеш, ADR 0010 п. 5), §12; словарь («номер отправки», «отпечаток отправки»); реестр долга (строка таблицы спеки про `bytea` уже поправлена — B001 1.3.1); английские версии | `docs/**` — сессия бэкенда | 16 |
| Ш10 | 3 | Миграции на рабочей базе (раздел 3) — до запуска новой сборки на 5090 | кода нет; вывод сценариев — в `data\backup\` | 5, 6, 7 |
| Ш11 | 4 | `atlas_try` заново и `migrate` на ней; прогон `.http` на 5093; `spec-reviewer`; тестировщик | кода нет | 9–11, 15а–15ж, 16 |

Ш7 и Ш8 делят только чтение: Ш8 не меняет `IWriteTransaction`, Ш7 не трогает `DataSetup.cs` и `Setup.cs`.

### 2. Отправка вопроса

**Команды.** `AskQuestion.Command(string Question, Guid? SubmissionId)` и `AskNextQuestion.Command(int QuestionId, int N, Guid? SubmissionId)` реализуют `ISubmittedCommand` (`Features/Questions/Submissions/`): `Guid? SubmissionId` и `SubmissionForm Form` — `own:<текст>` или `next:<id>:<n>`. Заголовок разбирает адрес (`SubmissionHeader.Parse`: `Guid.TryParseExact(…, "D")`, иначе `InvalidInputException` с ключом `invalid-input.detail.submission-id`) — это «разбор формы», он до посредника.

**Место в конвейере.** Один открытый шаг `SubmissionBehavior<TRequest, TResponse>` в `Features/Questions/Submissions/`, регистрируется в `ApplicationSetup` **между `LoggingBehavior` и `ValidationBehavior`**; для запроса не `ISubmittedCommand` — сразу `next`. Открытый шаг с проверкой типа, а не два закрытых: порядок закрытых и открытых регистраций в контейнере не гарантирован. Порядок «журнал → отправка → проверка → пробный прогон → обработчик» держит `PipelineTests`. Шаг:

1. Заводит срок: `CancellationTokenSource` на 190 с через `TimeProvider` (`new CancellationTokenSource(TimeSpan, TimeProvider)`), связанный с маркером остановки приложения; постоянная `QuestionDeadline.Total` рядом. Дальше по конвейеру идёт маркер срока. Срок — у любого вопроса, с номером и без.
2. Без номера — `next`. С номером: `ISubmissionReader.FindAsync(id)` → найден: отпечаток совпал — записанный `QuestionView` (200), нет — `SubmissionMismatchException`.
3. `ISubmissionLock.TryEnter(id)`. Занят записью «выполняю»: тот же отпечаток — `QuestionInProgressException`, другой — `SubmissionMismatchException`. Занят «проверяю»: ждать `Settled` до 5 с (всего на запрос, через `TimeProvider`), затем с пункта 2; не дождался — 409.
4. Взял (состояние «проверяю») — повторный `FindAsync`; найден — как в пункте 2. Нет — `lease.Execute(fingerprint)` («выполняю») и `next`.
5. `finally` — `lease.Dispose()`: обработчик к этому мигу уже зафиксировал или откатил.

**Замок.** `ISubmissionLock` и `SubmissionLock` — оба в `Atlas.Application` (зависимостей нет), **одиночка** (`AddSingleton` в `ApplicationSetup`); `ConcurrentDictionary<Guid, Entry>`, снятие — `TryRemove` парой ключ–значение. Ничего не ждёт сам.

```csharp
internal interface ISubmissionLock
{
    SubmissionAttempt TryEnter(Guid id);   // Lease (taken, phase Checking) or Hold (busy)
    SubmissionHold? Peek(Guid id);         // for GET by submission
}
internal interface ISubmissionLease : IDisposable { void Execute(string fingerprint); }
internal sealed record SubmissionHold(SubmissionPhase Phase, string? Fingerprint, Task Settled);
```

`Settled` завершается, когда запись покидает «проверяю» (стала «выполняю» или снята).

**Отпечаток.** Чистый `SubmissionFingerprint` (`Submissions/`): текст → одиночные суррогаты в U+FFFD → знаки `Format` (Cf) удаляются → `Normalize(FormC)` → пробельные и `Control` (Cc) — пробел → схлопнуть → обрезать края (B001 1.3.3: Cf удаляются до NFC); длина не режется, `HumanText.Clean` не вызывается. Хеш — SHA-256 от UTF-8 строки `own:<текст>` или `next:<id>:<n>` (числа — инвариантная культура); хранится `v1:` + 64 строчных шестнадцатеричных знака. `Matches(stored, form)` считает по версии из `stored`; неизвестная версия — «не совпал».

**Чтение с основной базы.** `SubmissionReader` (Application, scoped) читает через `IAtlasDb` с `AsNoTracking()`, не через `IAtlasReadDb`. Проекция вопроса выносится в `QuestionProjection` (статические методы над `IQueryable<Question>` и `IQueryable<RouteStep>`): ею пользуются `GetQuestion` (читающий вход) и `SubmissionReader` (основной). Для этого `IAtlasDb` ничего нового не нужно.

**Срок и фиксация.** Оба обработчика пишут через `IWriteTransactions.BeginAsync(ct)` (у `AskQuestion` сейчас один `SaveChangesAsync` — меняется): замки имён (раздел 4) → `SaveChangesAsync(ct)` → `ct.ThrowIfCancellationRequested()` → `CommitAsync(CancellationToken.None)`. Отмена по сроку до фиксации: шаг ловит `OperationCanceledException` при сработавшем сроке и бросает `AiTimeoutException` (ключ `ai-timeout.detail`); при остановке приложения — отмена идёт дальше как есть. `WriteTransaction.CommitAsync` любое исключение фиксации оборачивает в `CommitOutcomeUnknownException`. Шаг на него: запись остаётся «выполняю»; `FindAsync` **в новой области DI** (соединение запроса под подозрением), повтор раз в секунду, пока база не ответит или приложение не остановится; найден — 200 этому же запросу; нет — исходное исключение (500 `unexpected`), номер свободен. Без номера — сразу 500.

**Столкновение индекса.** `AtlasDbContext.SaveChangesAsync` переводит `DbUpdateException` с кодом 23505 в `UniqueConflictException(constraintName)`; шаг на `ix_question_submission_id` перечитывает и решает как в пункте 2.

**Запись номера.** Обработчик ставит `SubmissionId` и `SubmissionFingerprint` строке, которая становится заданным вопросом. Пробный прогон отдельной ветки не имеет: откат стирает номер, записанный раньше номер находит пункт 2.

**`GET /api/questions/by-submission/{submissionId:guid}`.** Сценарий `GetQuestionBySubmission` (`Query`, обработчик берёт `ISubmissionLock` и `ISubmissionReader`, не `IAtlasDb` — тест архитектуры не меняется): `Peek` — «выполняю» → 409; «проверяю» → ждать `Settled` до 5 с и снова `Peek`; свободно → `FindAsync` → 200 или `NotFoundException` (`not-found.detail.submission`). `Cache-Control: no-store` ставит адрес через `Response.OnStarting` — так он переживает очистку ответа обработчиком исключений; значение сверяет тест у 200, 404 и 409.

**Контракт.** У обоих `POST` — параметр заголовка `Idempotency-Key` с описанием и ответы 409, 422; `v1.json` пересобирается сборкой; небо пересобирает типы (план F001; TD-26). В `.http` — `@host` по умолчанию 5093 и запросы: повтор, другой текст, поиск по номеру.

### 3. Миграции 3 и 4

Создаются после правки настроек сущностей, из корня: `dotnet run src/tools/add-migration.cs -- UniqueVisit`, затем `-- QuestionSubmission`; по одной правке на миграцию (стандарт базы, §8.1).

- **`UniqueVisit`.** `VisitConfiguration`: `HasIndex(x => x.KnowledgeId).IsUnique()` — имя остаётся `ix_visit_knowledge_id`. Созданный `Up` дополняется руками первым оператором: блок `DO`, который при повторах `knowledge_id` в `atlas.visit` делает `RAISE EXCEPTION` со списком знаний и чисел строк. Затем то, что создал EF Core: удалить индекс и создать уникальный с тем же именем — одной транзакцией миграции. Удаляется только индекс, строки не трогаются; согласие автора — строка «миграция 3» спеки.
- **`QuestionSubmission`.** `Question.SubmissionId` (`Guid?`) и `SubmissionFingerprint` (`string?`); столбцы `submission_id uuid null`, `submission_fingerprint text null` с комментариями (`HasComment`, по-английски); уникальный индекс `ix_question_submission_id` без фильтра (пустые не сталкиваются); ограничение `ck_question_submission_pair`: `(submission_id IS NULL) = (submission_fingerprint IS NULL)`. Проверки формата отпечатка в схеме нет — на неё согласия нет. Столбцы без значения по умолчанию: таблица не переписывается.
- **Повторы в рабочей базе — отказ.** Миграция падает на блоке `DO`, транзакция откатывается, ничего не удаляется. Исполнитель строки не трогает: список повторов — автору через «Управление разработкой», какую строку оставить — решение автора.
- **Тесты (Ш2):** на временной базе с повтором посещения `UniqueVisit` отказывает и называет знание; вставка вопроса с номером без отпечатка нарушает ограничение; два вопроса с одним номером — нарушение индекса; `ModelTests` — модель равна снимку.

**Порядок на рабочей базе (Ш10; ведёт сессия бэкенда, шаг не пропускается):**

1. Остановить сервис продукта (5090) и пробу (5080). Старый код с новой схемой совместим, новый со старой — нет: **новая сборка на 5090 запускается только после шага 8.**
2. `backup.ps1 -Scope author`, затем `verify.ps1 -Name <файл>`.
3. `New-Rehearsal.ps1 -Dump <файл>` — база `atlas_rehearsal` из этой копии.
4. `Compare-Content.ps1 -Database atlas_rehearsal -Phase before`; из `src/Atlas.Api`: `dotnet run --no-launch-profile -- migrate --database atlas_rehearsal` (вывод с SQL — в файл рядом с копией); `-Phase after` — расхождений нет.
5. SQL из вывода шага 4 читает GPT (`cross-check`), при исчерпанном пределе — Fable (статья 18). Находка — назад в Ш2.
6. Запись не возобновлялась — копия шага 2 годится; иначе шаг 2 заново.
7. `Compare-Content.ps1 -Database atlas_probe -Phase before`; `migrate --database atlas_probe`; `-Phase after`.
8. `migrate --compare --database atlas_probe` — «No differences.», в истории четыре строки; новая копия слоя автора и `verify.ps1`.
9. `atlas_rehearsal` удаляется. `atlas_proto` не мигрируется. `atlas_try` и `atlas_test` — `New-Copy.ps1 -Force` и `migrate` на них.

### 4. Посещение, новые имена, очередь сессии

**Посещение.** `IVisitWriter.AddFirstAsync(knowledgeId, fromId, ct)` (`Features/Travel`, реализация `VisitWriter` в Infrastructure над `AtlasDbContext`): один оператор `INSERT INTO atlas.visit (knowledge_id, from_knowledge_id, via_link_id) VALUES (…, (SELECT id FROM atlas.link WHERE from_id = … AND to_id = … AND retired_at IS NULL ORDER BY id LIMIT 1)) ON CONFLICT (knowledge_id) DO NOTHING` через `ExecuteSqlAsync`; «первый вход» — число строк равно 1. `FlyTo` по-прежнему берёт `IWriteTransactions.BeginAsync` и `CommitAsync` — только ради пробного прогона (сырой SQL перехватчик не видит); замок вида 1 и чтение «строки ещё нет» уходят.

**Новые имена (уточнение 24).** В записи вопроса, сразу после `BeginAsync`:

1. Нормальные формы исходов `created` — без повторов. Ключ замка — первые четыре байта SHA-256 от UTF-8 нормальной формы как `int` (чистая функция `NameLockKeys.Of`, возвращает ключи по возрастанию без повторов; хеш свой, а не `hashtext`: порядок считается в коде и проверяется тестом без базы).
2. `IWriteTransaction.LockAllAsync(kind: 4, keys, ct)` — одна команда из операторов `SELECT pg_advisory_xact_lock(4, $k)` по возрастанию. Не один `SELECT … ORDER BY`: порядок вычисления функции в нём не обещан. Виды замков: 1 свободен, 2 — тесты, 3 — предложенный вопрос, 4 — новое имя.
3. Под замками — `IAtlasDb.Names` по этим нормальным формам (основная база, та же транзакция): найдено — исход становится `found` с этим знанием (при нескольких — меньший номер, как в уточнении 22), название для ответа читается тут же.
4. `Attach` группирует оставшиеся `created` по нормальной форме, а не по написанию: одно знание на форму.

Замок предложенного вопроса (вид 3) в `AskNextQuestion` берётся после замков имён — порядок един для всех записей вопроса.

**Очередь сессии (уточнение 25).** `ITrailLock.EnterAsync(ct)` (`Features/Travel`) → `IDisposable`; `FlyTo` и `GoBack` держат его от чтения следа до записи. Реализация `SessionTrailLock` (Api, scoped) над одиночкой `KeyedLocks` (`SemaphoreSlim` на ключ со счётчиком ссылок, запись удаляется с последним держателем). **Ключ — значение cookie `.atlas.session` из запроса, не `Session.Id`:** обращение к `Session.Id` загружает сессию до замка, и второй запрос прочёл бы старый след. Нет cookie — замка нет: у новой сессии нет соперника. `SessionTrailStore.LoadAsync` остаётся первым чтением сессии в запросе.

### 5. Коды и тексты ошибок

- **Ключи с типами** (`Application/Common/Errors`): `MessageKey0`, `MessageKey1<T0>`, `MessageKey2<T0, T1>` — имя ключа и метод `With(…)` по числу аргументов; `Message` — ключ и аргументы. Реестр — статические поля `MessageKey` (Application) и `MessageKeys` (Api, те же типы). `AtlasException(ProblemCode, Message)`; `Exception.Message` — ключ и аргументы по-английски. Валидаторы: `.WithMessageKey(MessageKey.QuestionTooLong.With(max))` (`MessageRules`, кладёт `Message` в `CustomState`); `ValidationBehavior` переносит его в `InvalidInputException`.
- **`ProblemCode`** — ещё `QuestionInProgress` (409), `SubmissionMismatch` (422). **`ProblemInfo(int Status, string Type, string TitleKey)`** — без текста. **`ProblemTable`:** `Of(ProblemCode)`; постоянные `ForbiddenOrigin`, `MethodNotAllowed`, `UnsupportedMediaType`, `Unexpected`; `OfFrameworkStatus(status)` по уточнению 18: 400 — `invalid-input`, 404 — `not-found`, 405, 415, иначе `http-<код>` с `http-error.title` и `http-error.detail` (статус — аргумент); 409 и 422 по статусу — тоже `http-<код>`; `All` — все коды таблицы для теста.
- **Писатель:** `IProblemWriter.WriteAsync(HttpContext, ProblemInfo, Message detail, Exception?, CancellationToken)` — строк не принимает, тексты берёт у `IStringLocalizer<Messages>`. Три пути сходятся в него: `AtlasExceptionHandler`, страницы кодов состояния, `CustomizeProblemDetails` (ответы проверки атрибутов) — последний затирает `title` и `detail` фреймворка всегда. Литералов `title` и `detail` в `Platform/Errors` не остаётся.
- **`title`:** `invalid-input` «Неверный запрос», `not-found` «Не найдено», `ai-timeout` «ИИ не ответил вовремя», `ai-bad-answer` «ИИ ответил не по форме», `ai-unavailable` «ИИ недоступен», `nothing-behind` «Позади ничего нет», `question-in-progress` «Ответ ещё пишется», `submission-mismatch` «Номер отправки занят», `forbidden-origin` «Запрос с чужого сайта», `method-not-allowed` «Метод не разрешён», `unsupported-media-type` «Неподдерживаемый тип тела», `unexpected` «Неожиданная ошибка», `http-error.title` «Ошибка запроса».
- **`detail`:** прежние тексты переезжают как есть, по ключу на случай (`<type>.detail.<случай>`); новые — по уточнениям 17 и 19. Два изменения: `ai-timeout.detail` один и без аргументов — «Ответ не успел прийти вовремя.» (уточнение 26); причина «не JSON» у `ai-bad-answer` больше не несёт английский текст исключения — он идёт в журнал.
- **Фильтр хостов (Ш4):** `options.IncludeFailureMessage = false`.
- **`MessageResourcesTests`:** (а) `<type>.title` у каждого кода из `ProblemTable.All` и пара `http-error`; (б) в ресурсах нет записей без ключа; (в) каждый шаблон разбирается `CompositeFormat.Parse`, набор подстановок равен `{0}…{n-1}` по числу аргументов типа ключа; (г) список файлов-исключений с текстами B001 пуст. Справочные данные (`LinkFamilyConfiguration`, миграции) и `RoutePrompt` — отдельный список «не сообщения», как в ADR 0009.
- **Тесты контракта:** `title` — русские; у 403 — все четыре поля; 405 с `Allow`, 415, неизвестный адрес; `http-<код>` — проверочная прослойка из `ConfigureTestServices`, которая отвечает 413 без тела и бросает `BadHttpRequestException(413)`; каждое тело — при `Accept` без JSON тоже.

### 6. Пути звезды с карточкой

`KnowledgeReader.ReadAsync`: карточка есть — `ways` равны связям карточки в их порядке, `draft.first_ways` не вызывается; туман считается тем же запросом с исключением связей карточки. Карточки нет — как сейчас. Тесты: звезда с карточкой, у которой связей меньше двенадцати, отдаёт ровно их; звезда без карточки — двенадцать по правилу.

### 7. Охрана тестовой базы

Обе проверки уже есть (`WorkingDatabaseGuard.Check` в конструкторе до подключения; метка — в `TestDatabase.InitializeAsync` на первом соединении, до любой записи). Ш6: проверка метки переезжает в `WorkingDatabaseGuard.CheckMark(string? comment)` — чистая, без базы; имя сравнивается строго — ровно `atlas_test`, без `Trim` и без снятия регистра (сейчас оба допускаются); тесты-теории: `atlas_probe`, `atlas_try`, `atlas_proto` (и с меткой копии), `ATLAS_TEST`, `atlas_test` с пробелом, `atlas_test` без метки — отказ; `atlas_test` с меткой — проходит. Проверка имени сравнивает и строку, которую соберёт сервис в `AtlasFactory` (`Atlas:Db:Database` после всех источников настроек), а не только `TestSettings`.

**Отступление при реализации (T30, принято при ревью Fable):** `TestDatabase` после проверки имени и метки копии сам применяет к `atlas_test` недостающие миграции и печатает их список. Копия общая для всех рабочих деревьев: черновая миграция одной сессии меняет её и для другой; освежать копию по-прежнему `New-Copy.ps1 -Force` (раздел 3, шаг 9).

### 8. Сверка содержимого и экземпляр для записи

**`src/tools/Compare-Content.ps1 -Database <имя> -Phase before|after`** (через `Pg.ps1`, только читает: `default_transaction_read_only = on`, `timezone = UTC`, `datestyle = ISO`).

- `before`: отказывается, если в `pg_stat_activity` есть другие соединения с этой базой (печатает их) — это и есть «запись остановлена»; по каждой таблице `atlas`, кроме `ef_migrations_history`, пишет в `data\backup\content-<база>-<время>.json` список столбцов, число строк, наибольший ключ и отпечаток `md5(string_agg(md5(row(<столбцы>)::text), '' order by <ключ>))`.
- `after`: считает то же **по списку столбцов из файла** и печатает «было — стало»; отдельно — новые строки истории миграций и число непустых значений новых столбцов у строк с ключом не больше прежнего наибольшего (должно быть 0). Расхождение — код выхода 1.

**`src/tools/New-Rehearsal.ps1 -Dump <файл>`:** `atlas_rehearsal` с пустой `draft.name` (как в `verify.ps1`) и `pg_restore -n atlas`; своя метка в комментарии базы; существующую базу удаляет только со своей меткой.

**`product-test-write`** (5093, `atlas_try`, ИИ из `replay`) уже есть в `.claude/launch.json`. Перед прогоном критериев: `New-Copy.ps1 -Name atlas_try -Force`, `migrate --database atlas_try`, `dotnet build`, запуск; журнал запуска называет `atlas_try` — без этой строки пишущие запросы не шлются. Гонки (15а, 15б, 15д, 15е) руками не воспроизводятся — их закрывают тесты; в `.http` — последовательные случаи.

### 9. Риски, непроверенное, тесты вперёд

**Тест пишется первым и сначала падает:** оба `POST` с одним номером и медленным ИИ (один вызов, 200 и 409); три запроса с заслонкой (A записал, B взял замок, повтор A — 200); потерянное подтверждение фиксации в обе стороны; срок 190 с на ручном `TimeProvider`; столкновение индекса — 200 и 422; `no-store` у трёх статусов; 15б; 15д с проверкой порядка ключей; 15е; тела 405, 415, `http-<код>`; наборы подстановок в ресурсах; отказ `UniqueVisit` на повторах; `atlas_try` с меткой — отказ; звезда с карточкой. Заслонки — обёртки из `ConfigureTestServices` над `IAiGateway`, `IWriteTransactions`, `ISubmissionLock`, `ITrailStore`; в коде продукта мест «для теста» нет.

**Не проверено — проверить в начале шага:**

- Порядок шагов MediatR 12.5.0 при трёх открытых шагах и новом между ними — `PipelineTests` (Ш7).
- `Response.OnStarting` против заголовков, которые ставит обработчик исключений (`no-cache,no-store`): если точное `no-store` не выходит — технический вопрос архитектору, не правка критерия.
- `Session.Id` действительно загружает сессию, а значение cookie доступно до неё — тест 15е с заслонкой это покажет (Ш8).
- Одиночный суррогат в JSON: дойдёт ли до отпечатка или отпадёт на разборе тела — тест; в обоих случаях не 500.
- Что EF Core 11 создаёт для смены индекса на уникальный (удалить и создать или иное) — прочесть SQL на шаге 4 порядка.
- `migrate --compare` на `atlas_rehearsal` с пустой `draft.name` не проверялся — обязателен только на рабочей базе.
- Ручной `TimeProvider` для срока пишется в тестах (пакета `Microsoft.Extensions.TimeProvider.Testing` нет и не добавляется).

**Риски:**

- **Тип отпечатка** — текст `v1:<hex>`; таблица спеки поправлена редакционно (B001 1.3.1).
- **Прообраз хеша** — форма без `v1:` (B001 1.3.1, уточнение 17); версия — только в сохранённом тексте. ADR 0010, дополнение 2, в этой части заменён спекой.
- **Невидимый знак внутри слова** — решено в B001 1.3.1: форматирующие знаки (Cf) удаляются, управляющие (Cc) — пробел; критерий 15а проверяется и на знаке внутри слова.
- **Перечитывание после потерянной фиксации** (ревью Fable волны 2, f6d4bad): повторяется только при сбоях связи с базой и ввода-вывода (`DbException`, `IOException`, `TimeoutException`, исчерпанные повторы EF); любая другая ошибка — тоже ответ базы: перечитывание прекращается, номер освобождается, ответ — исходная 500. Так «пока база не ответит» (уточнение 17, ADR 0010, дополнение 3) прочитано без вечного цикла на ошибке кода.
- **Потерянная фиксация:** перечитывание может не найти строку, пока сервер ещё дописывает фиксацию; повтор с тем же номером тогда упрётся в индекс и получит 200 — лишний вызов ИИ возможен, второй вопрос — нет.
- **Гарантии замка номера и очереди сессии — один экземпляр** (ADR 0010, дополнение 1, п. 6). `product` и `product-test-write` смотрят в разные базы и друг другу не мешают.
- **Срок не обрывает сверку мгновенно:** отмена доходит до базы запросом отмены; ответ 504 может прийти на секунды позже 190 с — срок неба (200 с) это покрывает.
- **Ш1 большой** (все места `throw`, три сборки): идёт первым и один; Ш7 и Ш8 начинаются с его коммита.

**Долг после версии:** TD-11 растёт (`SubmissionBehavior` — следить за длиной метода, разбить на шаги сразу); TD-13, TD-14 не трогаются; новый пункт — общий замок номера и сессии до второго экземпляра (условие запуска из ADR 0010); TD-22 — GPT не проверял этот раздел.

## Версия 1.4 — как строим

- **Спека:** версия 1.4, утверждена 16 декабря 2026 (§168, редакция 4694b7d). **Написал:** архитектор (Fable), 16 декабря. GPT не проверял.
- **Опора:** ADR 0002 (пробный прогон), 0008 (сборки, `public` — контракт между сборками), 0009 (тексты из ресурсов), 0010 с дополнениями 1–3; стандарт сервиса §2, §4, §6, §10, §12; стандарт базы — схема не меняется, миграций нет; TD-40, TD-41, TD-42. Поведение здесь не пересказывается — уточнения 27–40 спеки.
- Решения автора — только названные спекой (§168). Всё ниже — выбор архитектора по §88, автор может отменить. Новых пакетов, таблиц и адресов нет.
- **Сверка с конституцией:** статьи 13 и 14 (рабочая база: пробный прогон в неё больше не ходит, номера `IDENTITY` не тратятся), 15 (тексты отказа — в ресурсах), 22 (стек прежний), 24 (лишних вызовов ИИ нет), 25 (тесты — `atlas_test`; базу без метки изображает подмена чтения метки), 27 — расхождений нет.
- **Другая сторона:** адреса и типы не меняются; в `v1.json` меняются описания и примеры ответа 403 и описание `dry` у «Назад». Небо показывает `detail` любой ошибки (F001) — правок неба не нужно; `?dry` на `product` (5090) теперь даёт 403 — это уже записано в «Открытых вопросах» спеки.

### 1. Устройство

**Метка копии (TD-42).** Решение: читает и помнит метку `Atlas.Infrastructure`, отказывает `Atlas.Api`; `Atlas.Application` о метке не знает.

| Тип | Где | Что |
|---|---|---|
| `IDatabaseCopy` (`public`) | `Atlas.Infrastructure/Persistence/` | `Task<bool> IsCopyAsync(CancellationToken)` — единственное, что видит Api |
| `DatabaseCopy` (одиночка) | там же | Прочитанный ответ («копия» и «не копия») помнит до перезапуска; исключение чтения не запоминает и отдаёт наружу. Замка нет: два одновременных первых запроса могут прочесть дважды — ответ один |
| `ICopyMarkSource`, `CopyMarkSource` (`internal`, одиночка) | там же | Комментарий базы: своё соединение `NpgsqlConnection` по `DbOptions.ConnectionString` (как `ScratchDatabase`), запрос тот же, что у тестов (`TestDatabase.cs:49`). Не контекст запроса: при запуске области DI нет. Тесты подменяют именно его |
| `CopyMark` (`internal static`) | там же | Константа и `Is(string? comment)` — `string.Equals(…, Ordinal)`, без `Trim` |
| `DryRunForbiddenException`, `ProblemCode.DryRunForbidden`, `MessageKey.DryRunForbidden` | `Atlas.Application/Common/Errors/` | Отказ — исключение (стандарт, §6); бросает адрес, как `SubmissionHeader.Parse` бросает `InvalidInputException` |
| `WriteModeExtensions.RequestAsync(this WriteMode, bool? dry, IDatabaseCopy, CancellationToken)` | `Atlas.Api/Platform/Endpoints/` | Заменяет `Request`: `dry != true` — ничего; иначе `IsCopyAsync` → не копия — `DryRunForbiddenException`, копия — `IsDry = true`. Первая строка адреса, раньше `SubmissionHeader.Parse`; маркер — запроса: до отказа ничего не начато |
| `ForceDryCheck` (`IHostedLifecycleService`), `DryRunSetup.AddAtlasDryRun` | `Atlas.Api/Platform/DryRun/` (новая папка) | При `ForceDry` в `StartingAsync` — до `StartAsync` любой службы, значит до Kestrel — читает `IsCopyAsync`; не копия или сбой чтения — запись `Critical` с именем базы и причиной и исключение: хост не стартует, как при неверной настройке (`ValidateOnStart`), код выхода ненулевой. При сборке описания не регистрируется — образец `StartupReport.cs:19`. Режимы `migrate` и `home-network remember` хост не запускают, проверка их не касается |
| `ForbiddenExamplesTransformer` | `Atlas.Api/Platform/Errors/` | У операции с параметром `dry` и ответом 403 — два именованных примера `application/problem+json` (`forbidden-origin`, `dry-run-forbidden`) из `ProblemTable` и ресурсов |

- **403 → ProblemDetails:** строка `ProblemTable.Of(DryRunForbidden)` — 403, `dry-run-forbidden`, `MessageKeys.DryRunForbiddenTitle`; пишет общий `AtlasExceptionHandler`, нового пути нет. Сбой чтения метки — необработанное исключение → 500 `unexpected` тем же обработчиком.
- **Отвергнуто:** интерфейс в Application — у него не было бы ни одного потребителя в Application (отказ по спеке раньше конвейера); образец «Infrastructure объявляет, Api берёт» уже есть — `IHomeNetworkState` в `HomeNetworkGuard.cs:21`. Чтение в Api — SQL руками живёт в Infrastructure (§2). Шаг конвейера — запрещён уточнением 29. Фильтр адреса — фильтры Minimal API выполняются и при сбое привязки параметров: 403 обогнал бы 400 разбора. Проверка между `Build()` и `RunAsync()` в `Program.cs` — зависит от того, как `WebApplicationFactory` переживает выход из `Main`; служба хоста проверяется обычным тестом.
- **`WorkingDatabaseGuard` в продукт не переезжает:** охрана тестов не должна зависеть от кода, от которого охраняет. Три места с текстом метки (`New-Copy.ps1`, `CopyMark`, `WorkingDatabaseGuard.CopyMark`) связывает тест.

**Текст вопроса (TD-41).** `AskQuestion/Command.cs`: обработчик берёт `SubmissionText.Canonical(command.Question)`; валидатор проверяет пустоту по нему же; проверка длины — прежняя, по исходной строке. `AskNextQuestion` не меняется (текст — из базы, форма отпечатка `next:<id>:<n>`). `HumanText` остаётся без потребителей и удаляется.

**Сбой первого чтения (TD-40).** `SubmissionBehavior.HandleAsync`: первое `reader.FindAsync` цикла — в `try`; `catch` любого исключения, кроме отмены по маркеру (срок и остановка идут как шли): `locks.Peek(id)` (не `TryEnter` — при недоступной базе номер не берём) → нет записи — `throw;`; «выполняю» — 409 или 422 по отпечатку; «проверяю» — `wait.SettledAsync` из того же бюджета 5 с и снова `Peek`, без повторного чтения базы: «выполняю» — как выше, свободно — `throw;`, бюджет вышел — 409. Замена ошибки на 409 и 422 пишется в журнал (`LoggerMessage`, `Warning`, с исключением). Решение «по записи замка» — отдельный тип `Submissions/SubmissionHoldVerdict.cs`, им же пользуется нынешняя ветка `TryEnter` (TD-11: метод не растёт). Второе чтение, под своей записью «проверяю», не трогается: это не повтор.

### 2. Пакеты

Шаг 0 и шаг И — сессия бэкенда; А, Б, В — разным исполнителям одновременно, **общих файлов нет**. Новые тесты — в новых файлах.

| Пакет | Что | Файлы | Тесты (критерии) |
|---|---|---|---|
| 0 | Сессия бэкенда коммитит свои незакоммиченные правки: `Atlas.Tests/Features/SubmissionRaceTests.cs`, `SubmissionScenario.cs`, `Infrastructure/Gates/GateHooks.cs`, `GatedFactory.cs`, `openapi/v1.json`, документы | — | — |
| А | Метка копии и отказ (TD-42) | **Новые:** `Atlas.Infrastructure/Persistence/` — `IDatabaseCopy.cs`, `DatabaseCopy.cs`, `ICopyMarkSource.cs`, `CopyMarkSource.cs`, `CopyMark.cs`; `Atlas.Application/Common/Errors/DryRunForbiddenException.cs`; `Atlas.Api/Platform/DryRun/ForceDryCheck.cs`, `DryRunSetup.cs`; `Atlas.Api/Platform/Errors/ForbiddenExamplesTransformer.cs`. **Правка:** `Common/Errors/ProblemCode.cs`, `MessageKey.cs`; `Infrastructure/Persistence/DataSetup.cs`; `Api/Platform/Setup.cs`, `Platform/Endpoints/WriteModeExtensions.cs`, `Platform/Errors/ProblemTable.cs`, `Platform/Localization/MessageKeys.cs`, `Messages.resx`; четыре `Endpoint.cs` (`AskQuestion`, `AskNextQuestion`, `FlyTo`, `GoBack` — вызов, `<response code="403">` с обоими кодами, у «Назад» ещё `<param name="dry">`); `openapi/v1.json` (пересобирается сборкой); `Atlas.Api.http` — если нужен | Новые `Platform/CopyMarkTests.cs` (точное сравнение; три текста метки равны; память и «сбой не запоминается» со счётчиком чтений — 21), `Features/DryRunForbiddenTests.cs` (18, и 500-затем-решение из 21), `Features/ForceDryStartTests.cs` (17), новые фабрики `Infrastructure/CopyMarkFactories.cs` (наследники `AtlasFactory`, `GatedFactory`, `ForceDryFactory` с подменой `ICopyMarkSource`). Правка `Features/DocumentationTests.cs` (оба кода и оба примера — 21), при нужде `ErrorCodesTests.cs`. `DryRunTests`, `ForceDryTests` должны пройти без правок (14) |
| Б | Каноническая форма текста (TD-41) | **Правка:** `Features/Questions/AskQuestion/Command.cs`, `Submissions/SubmissionText.cs` (только комментарий). **Удаление:** `Common/Input/HumanText.cs` | Новый `Features/QuestionTextTests.cs` на `GatedFactory` (что получил ИИ — `Hooks.AiBefore`; 19). Правка `Features/ValidatorTests.cs`, `QuestionTests.cs`, `QuestionLimitTests.cs` — только там, где ждут прежнюю очистку |
| В | Повтор при сбое чтения (TD-40) | **Правка:** `Submissions/SubmissionBehavior.cs`. **Новый:** `Submissions/SubmissionHoldVerdict.cs`. Заслонки `Atlas.Tests/Infrastructure/Gates/*` правит только этот пакет и только если не хватит исключения из `Hooks.AfterFind` (`GateWrappers.cs:30`) | Правка `Features/SubmissionBehaviorTests.cs` (`MemoryReader` с отказом; все ветки, 5 с на ручных часах). Новый `Features/SubmissionReadFailureTests.cs` на `SubmissionScenario`: потерянная фиксация и сбой чтения — 409 и 422, «проверяю», нет записи — 500, ИИ один раз (20) |
| И | Сведение | Документы: стандарт §2, §4, §6 (второе названное `catch (Exception)`), §10, §12; ADR 0002 — дополнение «только на копии»; ADR 0008 и стандарт — `HumanText` убран; реестр долга (TD-40 сторона сервиса, TD-41, TD-42 закрыты); словарь («метка копии»); английские версии | Полный `dotnet test`; `v1.json` без чужих правок; запуск `product-test` (5091) и `product-test-write` (5093, `dry=true` работает); `spec-reviewer`; тестировщик (16) |

### 3. Порядок и риски

- **Порядок:** 0 → А, Б, В одновременно → И. Между А, Б и В порядка нет. Тест пишется первым и сначала падает (§12).
- **Сборка и тесты — по очереди.** Каталоги `bin` и `obj` общие, а `TestDatabase` берёт замок прогона: второй одновременный `dotnet test` падает с «Another test run is going on». Исполнитель в своём рабочем дереве собирает свободно; прогон тестов с базой — по одному, очередь держит сессия бэкенда.
- **`v1.json` меняет только пакет А.** Если сборка Б или В показала в нём разницу — она чужая, в коммит не идёт.
- **Проверочные экземпляры.** Все конфигурации с `ForceDry` в `.claude/launch.json` смотрят в `atlas_test` или `atlas_qa` — копии; экземпляр на копии без метки (сделанной не `New-Copy.ps1`) после А не запустится — так и задумано. `product` (`appsettings.json`: `ForceDry: false`) при запуске метку не читает.
- **Не проверено — проверить в начале пакета:** исключение из `StartingAsync` под `WebApplicationFactory` доходит до теста и ни один запрос не обслужен (А); именованные примеры ответа у `Microsoft.AspNetCore.OpenApi` 11 и их вид в `v1.json` (А); `CancellationToken` у адресов вопроса не меняет описание (А); ключ записанного ответа ИИ (`ReplayGateway`) теперь — каноническая форма: файлы `replay` тестов с точным ключом перечитать (Б).
- **Длина после NFC (Б):** каноническая форма изредка длиннее исходной строки (знаки, которые NFC раскладывает); предел проверяется по исходной, обрезки нет (уточнение 30) — записанный текст может превысить предел на несколько знаков.
- **Выход при отказе запуска (А)** — необработанное исключение со стеком в консоли, а не аккуратный код 1: так же сервис ведёт себя при неверной настройке; `Program.cs` не трогается.
- **Долг после версии:** TD-39 остаётся; TD-11 — следить за `SubmissionBehavior`; GPT не проверял этот раздел (к TD-22).

### 4. Ответы тестировщику (вопросы Q1–Q11 в `docs/qa/B001-1.4-test-cases.en.md`, 16 декабря)

Поведение спеки не меняют; выбор сессии бэкенда (§88).

- **Q1, порядок у адреса:** привязка тела (форма JSON) → отказ `dry` → разбор `Idempotency-Key` → конвейер. На базе без метки ключ не UUID при `dry=true` — 403; тело не той формы — 400. Проверка атрибутов тела (`[Required]` у вопроса, `AddValidation`) — часть разбора запроса: тело без вопроса — тоже 400 раньше отказа (ревью Fable, тест `A_body_without_a_question_is_a_bad_request_before_the_refusal`).
- **Q2, что такое `dry`:** `bool?` из строки запроса: `true` в любом регистре — пробный; `false` — обычный; голый `?dry`, `dry=`, `dry=1` и прочее — 400 привязки, раньше отказа (поправка по тесту пакета А: привязка `bool?` пустое значение не принимает).
- **Q3:** текст только из знаков нулевой ширины — 400 `invalid-input` (пустота — по канонической форме, длина — по исходной).
- **Q4:** одиночный суррогат в JSON отвергает разбор — 400; замена на U+FFFD по HTTP недостижима.
- **Q5:** ключ записанного ответа ИИ — текст, который отправил сервис (каноническая форма); «что получил ИИ» — автотест.
- **Q6:** следующие вопросы не меняются: текст — подсказка из базы, отпечаток `next:<id>:<n>` от текста не зависит (раздел 1).
- **Q7:** удаление Cf ломает эмодзи с ZWJ и знаки направления письма — принято: содержимое атласа только русское (статья 15).
- **Q8:** копия копии — копия; база без метки для проверок — `atlas_nomark` (пустая, миграции продукта, своя иная пометка; экземпляр `qa-nomark`, 5193; решение сессии управления).
- **Q9:** действует уточнение 31. Если номер, пока повтор ждал, освободился и тут же его взял другой запрос, повтор решает по записи нового владельца (409, 422 или снова ждать в тех же 5 секундах), а не исходной 500: критерий 20 — «по тому, чем стала запись» (выбор сессии бэкенда после `spec-reviewer`, автор может отменить). Иначе: чтение уже не удалось — запись освободилась — исходная 500 без второго чтения; повтор неба тем же номером (§163) получает 200.
- **Q10:** запущенный экземпляр с `ForceDry` работает до перезапуска, даже если пометку сняли.
- **Q11:** адреса `GET` не принимают `dry`: `dry=true` у них не учитывается, отказа нет.
