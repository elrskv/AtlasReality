using Atlas.Api.Platform;
using Atlas.Api.Platform.Commands;
using Atlas.Api.Platform.Endpoints;
using Atlas.Api.Platform.Errors;
using Atlas.Api.Platform.Localization;
using Atlas.Api.Platform.Network;
using Atlas.Api.Platform.Sky;
using Atlas.Infrastructure.Network;
using Atlas.Infrastructure.Persistence.Migrating;

// Three modes of one program (plan B001, plan B002 1.1): "migrate --database <name>" and "home-network remember" run a command and
// exit; anything else is the service. The mode is read first, before the host is built, so a command never starts the web server.
LaunchMode mode;
try
{
    mode = CommandLine.Parse(args);
}
catch (ArgumentException e)
{
    // Exit code 2: a mistake in the arguments, as opposed to 1, which a command returns when it refuses.
    await Console.Error.WriteLineAsync(e.Message);
    return 2;
}

bool serves = mode is LaunchMode.Serve;
// In a command mode the command line is not given to the host: the host would read "migrate" and "--database" as its own settings.
WebApplicationBuilder builder = WebApplication.CreateBuilder(serves ? args : []);
if (mode is LaunchMode.Migrate migrate)
{
    // The database named on the command line replaces the setting; MigrateCommand then checks the two agree before it touches anything.
    builder.Configuration["Atlas:Db:Database"] = migrate.Arguments.Database;
}

if (!serves)
{
    builder.Logging.SetMinimumLevel(LogLevel.Warning);
}
// A command never serves: the network is not configured for it and its settings are not checked at launch, so a wrong address does not
// stop `migrate` (spec B002, task T12). `home-network remember` reads them through the file of the router: a wrong value is a refusal
// with the message (exit 1).
builder.AddAtlasPlatform(serves: serves);

WebApplication app = builder.Build();
// The report of a command goes to the console; the application log would drown it, hence the Warning level above.
switch (mode)
{
    case LaunchMode.Migrate command:
        // The command is composed by the host and lives in a scope of its own, like a request (TD-13).
        await using (AsyncServiceScope scope = app.Services.CreateAsyncScope())
        {
            return await scope.ServiceProvider.GetRequiredService<IMigrateCommand>()
                .RunAsync(command.Arguments, Console.Out, CancellationToken.None);
        }
    case LaunchMode.RememberHomeNetwork:
        return app.Services.GetRequiredService<IHomeNetworkCommand>().Run(Console.Out);
}

// The very first step: a request on the home address is cut off while the home network is not confirmed (spec B002, plan 1.1).
app.UseMiddleware<HomeNetworkGuard>();
// The language of the request next: every text that goes out of the service is read after this step (ADR 0009).
app.UseAtlasLocalization();
// Order matters: the exception handler first, so an AtlasException from anything below becomes ProblemDetails (ADR 0008);
// the status-code pages give an empty 404 or 405 the same shape; the session comes before the endpoints that read the trail.
app.UseExceptionHandler();
app.UseAtlasStatusCodePages();
// Before the compression, the files, the session and the addresses: a request from a foreign site is refused without touching them.
app.UseMiddleware<OriginGuard>();
// Right after it: the description and its page answer only a connection on 127.0.0.1, any other gets 404 (spec B002, clarification 9).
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
