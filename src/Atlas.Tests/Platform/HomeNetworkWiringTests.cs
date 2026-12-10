using Atlas.Api.Platform;
using Atlas.Infrastructure.Network;
using Atlas.Tests.Infrastructure;
using Microsoft.AspNetCore.Builder;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;

namespace Atlas.Tests.Platform;

/// <summary>
/// Where the watch of the home network is registered (spec B002, plan 1.1, amendment 7): only in a service that serves and has a home
/// address set. Read off the registrations of a builder made as <c>Program.cs</c> makes it; no host is started and nothing listens.
/// </summary>
public sealed class HomeNetworkWiringTests
{
    [Theory]
    [InlineData("", true, false)]
    [InlineData("  ", true, false)]
    [InlineData("auto", true, true)]
    [InlineData("192.168.50.10", true, true)]
    [InlineData("auto", false, false)]
    [InlineData("", false, false)]
    public void The_watch_is_registered_for_a_serving_service_with_a_home_address_set_and_nowhere_else(
        string home, bool serves, bool expected)
    {
        WebApplicationBuilder builder = Builder(home);

        builder.AddAtlasPlatform(serves: serves);

        bool registered = builder.Services.Any(
            d => d.ServiceType == typeof(IHostedService) && d.ImplementationType == typeof(HomeNetworkWatch));
        Assert.Equal(expected, registered);
    }

    [Fact]
    public void The_state_and_the_guard_services_are_there_without_a_home_address_and_the_state_is_not_confirmed()
    {
        WebApplicationBuilder builder = Builder("");
        builder.AddAtlasPlatform(serves: true);
        using WebApplication app = builder.Build();

        IHomeNetworkState state = app.Services.GetRequiredService<IHomeNetworkState>();

        Assert.False(state.IsConfirmed);
        Assert.Null(app.Services.GetRequiredService<ListenPlan>().Home);
    }

    private static WebApplicationBuilder Builder(string home)
    {
        WebApplicationBuilder builder = WebApplication.CreateBuilder(
            new WebApplicationOptions { ContentRootPath = TestSettings.ServiceContentRoot, EnvironmentName = "Test" });
        foreach ((string key, string? value) in TestSettings.Overrides)
        {
            builder.Configuration[key] = value;
        }

        builder.Configuration["Atlas:Network:HomeAddress"] = home;
        // Never the real data folder: a plan with no home address does not read it, but the setting is the test's own all the same.
        builder.Configuration["Atlas:Network:Path"] = Path.Combine(Path.GetTempPath(), "atlas-tests-wiring");
        builder.Configuration["Urls"] = "http://127.0.0.1:5090";
        return builder;
    }
}
