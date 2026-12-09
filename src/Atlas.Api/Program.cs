using Atlas.Infrastructure.Persistence.Migrating;
using Atlas.Api.Platform;
using Atlas.Application.Common.Endpoints;

MigrateArguments? migrate;
try
{
    migrate = MigrateArguments.Parse(args);
}
catch (ArgumentException e)
{
    await Console.Error.WriteLineAsync(e.Message);
    return 2;
}

var builder = WebApplication.CreateBuilder(migrate is null ? args : []);
if (migrate is not null)
{
    builder.Configuration["Atlas:Db:Database"] = migrate.Database;
    builder.Logging.SetMinimumLevel(LogLevel.Warning);
}
builder.AddAtlasPlatform();

var app = builder.Build();
if (migrate is not null)
    return await MigrateCommand.RunAsync(app.Services, migrate, Console.Out, CancellationToken.None);

app.UseExceptionHandler();
app.UseStatusCodePages();
app.UseSession();
app.MapOpenApi();
app.MapEndpoints();
await app.RunAsync();
return 0;

/// <summary>Entry point, visible to the tests (WebApplicationFactory).</summary>
public partial class Program;
