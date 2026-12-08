using Atlas.Service;
using Npgsql;

// Atlas of Knowledge - service, PoC. Probe 017: question -> route -> knowledge -> transition, everything is stored.
// One-off code in prototype/: not the product architecture. See docs/probes/017-service-skeleton.ru.md.

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddSingleton(_ => Db.Connect(builder.Configuration, builder.Environment.ContentRootPath));
builder.Services.AddSingleton<Db>();
builder.Services.AddSingleton<Ai>();
builder.Services.AddSingleton<Flows>();
// The trail of a sitting lives in the session, the session lives in IDistributedCache (author's decision, discussion 2, section 52).
// In memory for now; Redis later is this one line: AddStackExchangeRedisCache.
builder.Services.AddDistributedMemoryCache();
builder.Services.AddSession(o =>
{
    o.Cookie.Name = "atlas.session"; o.Cookie.HttpOnly = true; o.Cookie.IsEssential = true;
    o.IdleTimeout = TimeSpan.FromHours(builder.Configuration.GetValue("Atlas:Session:IdleHours", 12));
});

var app = builder.Build();
app.UseDefaultFiles();
app.UseStaticFiles();
app.UseSession();

// errors as JSON: the AI being unavailable is 502, the rest is 500
app.Use(async (ctx, next) =>
{
    try { await next(ctx); }
    catch (Exception e) when (e is AiException or NpgsqlException or KeyNotFoundException or InvalidOperationException)
    {
        app.Logger.LogError(e, "Request failed");
        if (ctx.Response.HasStarted) throw;
        ctx.Response.StatusCode = e is AiException ? 502 : 500;
        await ctx.Response.WriteAsJsonAsync(new { error = e.Message, kind = e.GetType().Name });
    }
});

// Atlas:ForceDry=true makes every writing address a dry run whatever the caller asks for:
// an instance started for testing cannot write to the database.
var forceDry = app.Configuration.GetValue("Atlas:ForceDry", false);

var api = app.MapGroup("/api");
static IResult Json(string? json) => json is null ? Results.NotFound(new { error = "not found" }) : Results.Text(json, "application/json");

api.MapGet("/health", async (Db db, Ai ai) =>
{
    await using var c = await db.Open();
    var aiJson = System.Text.Json.JsonSerializer.Serialize(new { mode = ai.Mode, model = ai.Model });
    return Results.Text("{\"db\": " + await Queries.Health(c) + ", \"ai\": " + aiJson + ", \"forceDry\": " + (forceDry ? "true" : "false") + "}", "application/json");
});

api.MapGet("/search", async (string q, Db db) =>
{
    q = string.Join(' ', q.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
    if (q.Length < 3) return Results.Text("[]", "application/json");
    await using var c = await db.Open();
    return Json(await Queries.Search(c, q[..Math.Min(q.Length, 80)]));
});

api.MapGet("/knowledge/{id:int}", async (int id, Db db) =>
{
    await using var c = await db.Open();
    return Json(await Queries.Knowledge(c, id));
});

// writes the card: description, links, claims. dry=true stores nothing
api.MapPost("/knowledge/{id:int}/card", async (int id, bool? dry, Flows flows, CancellationToken ct) =>
    Json(await flows.Card(id, forceDry || (dry ?? false), ct)));

api.MapGet("/questions", async (Db db) =>
{
    await using var c = await db.Open();
    return Json(await Queries.Questions(c));
});

api.MapGet("/questions/{id:int}", async (int id, Db db) =>
{
    await using var c = await db.Open();
    return Json(await Queries.Question(c, id));
});

// a new question: {"body": "...", "parentId": 12}
api.MapPost("/questions", async (AskRequest req, bool? dry, Flows flows, CancellationToken ct) =>
    string.IsNullOrWhiteSpace(req.Body)
        ? Results.BadRequest(new { error = "body is empty" })
        : Json(await flows.Ask(req.Body, null, req.ParentId, forceDry || (dry ?? false), ct)));

// a follow-up question suggested after an earlier answer
api.MapPost("/questions/{id:int}/ask", async (int id, bool? dry, Flows flows, CancellationToken ct) =>
    Json(await flows.Ask(null, id, null, forceDry || (dry ?? false), ct)));

// A flight: {"knowledgeId": 1, "fromKnowledgeId": 2, "viaLinkId": 3, "questionId": 4}.
// Every flight goes to the trail of the session. The database gets one row per star, on the first arrival only:
// which stars are lit must outlive the sitting, the restart of the service and the change of device.
api.MapPost("/trail", async (Move move, bool? dry, HttpContext http, Db db) =>
{
    var opened = false;
    if (!forceDry && dry != true)
    {
        await using var c = await db.Open();
        opened = await Queries.OpenStar(c, move.KnowledgeId, move.FromKnowledgeId, move.ViaLinkId, move.QuestionId);
    }
    var trail = Trail.Read(http.Session);
    trail.Add(move with { At = DateTimeOffset.UtcNow });
    Trail.Write(http.Session, trail);
    return Results.Ok(new { moves = trail.Count, opened });
});

api.MapGet("/trail", (HttpContext http) => Results.Json(Trail.Read(http.Session)));

api.MapGet("/sky", async (Db db) =>
{
    await using var c = await db.Open();
    return Json(await Queries.Sky(c));
});

// the sky page: everything at start, and one knowledge on arrival
api.MapGet("/seed", async (Db db) =>
{
    await using var c = await db.Open();
    return Json(await Queries.Seed(c));
});

api.MapGet("/seed/node/{id:int}", async (int id, Db db) =>
{
    await using var c = await db.Open();
    return Json(await Queries.SeedNode(c, id));
});

app.Run();

record AskRequest(string? Body, int? ParentId);
