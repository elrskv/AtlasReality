using Atlas.Service.Platform;
using Atlas.Service.Platform.Endpoints;

var builder = WebApplication.CreateBuilder(args);
builder.AddAtlasPlatform();

var app = builder.Build();
app.UseExceptionHandler();
app.UseStatusCodePages();
app.UseSession();
app.MapOpenApi();
app.MapEndpoints();
await app.RunAsync();

/// <summary>Entry point, visible to the tests (WebApplicationFactory).</summary>
public partial class Program;
