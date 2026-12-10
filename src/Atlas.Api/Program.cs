using Atlas.Api.Platform;
using Atlas.Api.Platform.Endpoints;
using Atlas.Api.Platform.Errors;
using Atlas.Api.Platform.Localization;
using Atlas.Api.Platform.Network;
using Atlas.Api.Platform.Sky;
using Atlas.Infrastructure.Persistence.Migrating;

// Two modes of one program (plan B001): "migrate --database <name>" runs the migration command and exits; anything else is the service.
// The mode is read first, before the host is built, so a migration never starts the web server.
MigrateArguments? migrate;
try
{
    migrate = MigrateArguments.Parse(args);
}
catch (ArgumentException e)
{
    // Exit code 2: a mistake in the arguments, as opposed to 1, which the command returns when the schema differs.
    await Console.Error.WriteLineAsync(e.Message);
    return 2;
}

// In migrate mode the command line is not given to the host: the host would read "migrate" and "--database" as its own settings.
WebApplicationBuilder builder = WebApplication.CreateBuilder(migrate is null ? args : []);
if (migrate is not null)
{
    // The database named on the command line replaces the setting; MigrateCommand then checks the two agree before it touches anything.
    builder.Configuration["Atlas:Db:Database"] = migrate.Database;
    builder.Logging.SetMinimumLevel(LogLevel.Warning);
}
// A migration never serves: the network is not configured for it, a wrong address cannot stop it (spec B002, task T12).
builder.AddAtlasPlatform(serves: migrate is null);

WebApplication app = builder.Build();
// The report of the command goes to the console; the application log would drown it, hence the Warning level above.
if (migrate is not null)
{
    return await MigrateCommand.RunAsync(app.Services, migrate, Console.Out, CancellationToken.None);
}

// The language of the request first: every text that goes out of the service is read after this step (ADR 0009).
app.UseAtlasLocalization();
// Order matters: the exception handler first, so an AtlasException from anything below becomes ProblemDetails (ADR 0008);
// the status-code pages give an empty 404 or 405 the same shape; the session comes before the endpoints that read the trail.
app.UseExceptionHandler();
app.UseAtlasStatusCodePages();
// Before the compression, the files, the session and the addresses: a request from a foreign site is refused without touching them.
app.UseMiddleware<OriginGuard>();
// Right after it: the description and its page answer only a connection on 127.0.0.1, any other gets 404 (spec B002, clarification 8).
app.UseMiddleware<LocalOnlyGuard>();
// Compression stands before the files and the addresses, so both are compressed.
app.UseResponseCompression();
// The sky: 503 for the page while it is not built, then the files of the build (spec B002); an unknown path goes on to the 404 above.
app.UseAtlasSky();
app.UseSession();
// Serves the OpenAPI document at /openapi/v1.json; the same document is written to openapi/v1.json at build time (the contract).
app.MapOpenApi();
// The documentation page: it has no description of its own and reads the document above (spec B001, clarification 1, criterion 8a).
// Open in every environment, like the document; the page is served from /swagger.
app.UseSwaggerUI(o =>
{
    o.RoutePrefix = "swagger";
    o.SwaggerEndpoint("/openapi/v1.json", "Atlas API v1");
});
// Maps every IEndpoint of this assembly (the sender.Send(...) calls inside them are MediatR, see EndpointRegistration).
app.MapEndpoints();
await app.RunAsync();
return 0;

/// <summary>Entry point, visible to the tests (WebApplicationFactory).</summary>
public partial class Program;
