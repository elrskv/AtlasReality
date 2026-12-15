using Atlas.Api.Platform;
using Atlas.Api.Platform.Background;
using Atlas.Tests.Infrastructure;
using Microsoft.AspNetCore.Builder;
using Microsoft.Extensions.Hosting;

namespace Atlas.Tests.Platform;

/// <summary>
/// Where the background service of the checks is registered (ADR 0011): in a service that serves, and not in a command mode such as
/// <c>migrate</c>. Read off the registrations of a builder made as <c>Program.cs</c> makes it; no host is started.
/// </summary>
public sealed class BackgroundWiringTests
{
    [Theory]
    [InlineData(true, true)]
    [InlineData(false, false)]
    public void The_worker_is_registered_for_a_service_that_serves_and_not_for_a_command_mode(bool serves, bool expected)
    {
        WebApplicationBuilder builder = WebApplication.CreateBuilder(
            new WebApplicationOptions { ContentRootPath = TestSettings.ServiceContentRoot, EnvironmentName = "Test" });
        foreach ((string key, string? value) in TestSettings.Overrides)
        {
            builder.Configuration[key] = value;
        }

        builder.Configuration["Atlas:Network:HomeAddress"] = "";
        builder.Configuration["Atlas:Network:Path"] = Path.Combine(Path.GetTempPath(), "atlas-tests-wiring");
        builder.Configuration["Urls"] = "http://127.0.0.1:5090";

        builder.AddAtlasPlatform(serves: serves);

        bool registered = builder.Services.Any(
            d => d.ServiceType == typeof(IHostedService) && d.ImplementationType == typeof(VerificationWorker));
        Assert.Equal(expected, registered);
    }
}
