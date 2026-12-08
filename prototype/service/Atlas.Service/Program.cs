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

// The service has no login: it is for the home network. Two cheap guards against a web page opened in a browser there:
// the host must be this PC by address (not a name an outside site can point here), and a writing request that
// names its origin must come from the page of this very service.
app.Use(async (ctx, next) =>
{
    var host = ctx.Request.Host.Host;
    string? refuse = null;
    if (host != "localhost" && !System.Net.IPAddress.TryParse(host.Trim('[', ']'), out _)) refuse = "unknown host";
    else if (!HttpMethods.IsGet(ctx.Request.Method) && !HttpMethods.IsHead(ctx.Request.Method)
             && ctx.Request.Headers.Origin.ToString() is { Length: > 0 } origin
             && !(Uri.TryCreate(origin, UriKind.Absolute, out var o) && string.Equals(o.Authority, ctx.Request.Host.Value, StringComparison.OrdinalIgnoreCase)))
        refuse = "a request from another site";
    if (refuse is null) { await next(ctx); return; }
    ctx.Response.StatusCode = 403;
    await ctx.Response.WriteAsJsonAsync(new { error = refuse });
});

// what a person types: no control characters, no surrogate pair cut in half
static string Clean(string? s, int max)
{
    var t = new string((s ?? "").Where(ch => !char.IsControl(ch) || ch is '\n' or '\t').ToArray()).Trim();
    if (t.Length > max) t = t[..(char.IsHighSurrogate(t[max - 1]) ? max - 1 : max)];
    return t;
}
const int MaxQuestion = 1000;

// Atlas:ForceDry=true makes every writing address a dry run whatever the caller asks for:
// an instance started for testing cannot write to the database.
var forceDry = app.Configuration.GetValue("Atlas:ForceDry", false);

// The AI call and the write that follows are not tied to the connection: a phone whose screen went dark drops the request,
// the answer is still stored, and the page finds it when the phone is back. They stop only together with the service.
var stopping = app.Lifetime.ApplicationStopping;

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
    // '%' and '_' are wildcards of the search itself: without them "%%%" would scan every name
    q = Clean(string.Join(' ', q.Replace('%', ' ').Replace('_', ' ').Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries)), 80);
    if (q.Length < 3) return Results.Text("[]", "application/json");
    await using var c = await db.Open();
    return Json(await Queries.Search(c, q));
});

api.MapGet("/knowledge/{id:int}", async (int id, Db db) =>
{
    await using var c = await db.Open();
    return Json(await Queries.Knowledge(c, id));
});

// writes the card: description, links, claims. dry=true stores nothing
api.MapPost("/knowledge/{id:int}/card", async (int id, bool? dry, Flows flows) =>
    Json(await flows.Card(id, forceDry || (dry ?? false), stopping)));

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
api.MapPost("/questions", async (AskRequest req, bool? dry, Flows flows) =>
{
    if ((req.Body?.Length ?? 0) > MaxQuestion) return Results.BadRequest(new { error = $"the question is longer than {MaxQuestion} characters" });
    var body = Clean(req.Body, MaxQuestion);
    return body.Length == 0
        ? Results.BadRequest(new { error = "body is empty" })
        : Json(await flows.Ask(body, null, req.ParentId, forceDry || (dry ?? false), stopping));
});

// a follow-up question suggested after an earlier answer
api.MapPost("/questions/{id:int}/ask", async (int id, bool? dry, Flows flows) =>
    Json(await flows.Ask(null, id, null, forceDry || (dry ?? false), stopping)));

// A flight: {"knowledgeId": 1, "fromKnowledgeId": 2, "viaLinkId": 3, "questionId": 4}.
// Every flight goes to the trail of the session. The database gets one row per star, on the first arrival only:
// which stars are lit must outlive the sitting, the restart of the service and the change of device.
api.MapPost("/trail", async (Move move, bool? dry, HttpContext http, Db db) =>
{
    bool opened;
    await using (var c = await db.Open())
    {
        // a dry run goes the same way and is rolled back, so a star, a link or a question that does not exist is refused in both
        try { opened = await Queries.OpenStar(c, move.KnowledgeId, move.FromKnowledgeId, move.ViaLinkId, move.QuestionId, forceDry || dry == true); }
        catch (PostgresException e) when (e.SqlState == PostgresErrorCodes.ForeignKeyViolation)
        { return Results.NotFound(new { error = "the flight names a knowledge, a link or a question that does not exist" }); }
    }
    var trail = Trail.Read(http.Session);
    trail.Add(move with { At = DateTimeOffset.UtcNow });
    Trail.Write(http.Session, trail);
    return Results.Ok(new { moves = Math.Min(trail.Count, Trail.Max), opened });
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
