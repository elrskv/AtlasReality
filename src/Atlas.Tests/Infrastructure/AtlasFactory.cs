using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.Configuration;

namespace Atlas.Service.Tests.Infrastructure;

/// <summary>The service under test, on the test database with the AI from replay files (TestSettings).</summary>
public class AtlasFactory : WebApplicationFactory<Program>
{
    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Test");
        // In memory, never on the product port 5090 from appsettings.json
        builder.UseTestServer();
        builder.ConfigureAppConfiguration(config => config
            .AddInMemoryCollection(TestSettings.Overrides)
            // The test server reports the address from appsettings.json without listening on it; keep the log quiet
            .AddInMemoryCollection(new Dictionary<string, string?> { ["Logging:LogLevel:Default"] = "Warning" })
            .AddEnvironmentVariables()
            .AddInMemoryCollection(Extra));
    }

    /// <summary>Settings a derived factory adds on top of everything.</summary>
    protected virtual IReadOnlyDictionary<string, string?> Extra => new Dictionary<string, string?>();
}
