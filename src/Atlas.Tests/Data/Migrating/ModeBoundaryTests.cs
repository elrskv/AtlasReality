using System.Net.NetworkInformation;
using Atlas.Api.Platform;
using Atlas.Api.Platform.Sky;
using Atlas.Infrastructure.Network;
using Atlas.Infrastructure.Persistence.Migrating;
using Atlas.Infrastructure.Settings;
using Atlas.Tests.Infrastructure;
using Microsoft.AspNetCore.Builder;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace Atlas.Tests.Data.Migrating;

/// <summary>
/// The <c>migrate</c> mode touches neither the network nor the sky (spec B002, T12): the plan, the sky files and
/// the sky settings are replaced here by ones that fail when asked, the home address is nonsense and <c>Urls</c> is absent, and the
/// comparison with the migrations still passes. The host is built as <c>Program.cs</c> builds it for <c>migrate</c>. The build of the
/// OpenAPI description is checked by the build itself: it runs with no <c>data\</c> folder and no network settings (see the task list).
/// </summary>
public sealed class ModeBoundaryTests(TestDatabase database)
{
    [Fact]
    public async Task Migrate_compare_passes_with_a_wrong_home_address_and_no_Urls_and_asks_for_no_network_or_sky()
    {
        WebApplicationBuilder builder = WebApplication.CreateBuilder(
            new WebApplicationOptions { ContentRootPath = TestSettings.ServiceContentRoot, EnvironmentName = "Test" });
        foreach ((string key, string? value) in TestSettings.Overrides)
        {
            builder.Configuration[key] = value;
        }

        // As the migrate branch of Program.cs does: the named database replaces the setting, the log is quiet.
        builder.Configuration["Atlas:Db:Database"] = database.Name;
        builder.Configuration["Atlas:Network:HomeAddress"] = "nonsense";
        builder.Configuration["Urls"] = null;
        builder.Logging.SetMinimumLevel(LogLevel.Warning);
        builder.AddAtlasPlatform(serves: false);
        builder.Services.AddSingleton<IListenPlanner>(new Forbidden());
        builder.Services.RemoveAll<ISkyFiles>();
        builder.Services.AddSingleton<ISkyFiles>(_ => throw new InvalidOperationException("The sky files were asked for."));
        builder.Services.AddSingleton<IValidateOptions<SkyOptions>>(new Forbidden());
        builder.Services.AddSingleton<IConfigureOptions<SkyOptions>>(new Forbidden());
        // The adapters of the PC, the file of the router and the check of the network settings are as forbidden as the plan.
        builder.Services.RemoveAll<INetworkAdapters>();
        builder.Services.AddSingleton<INetworkAdapters>(new Forbidden());
        builder.Services.RemoveAll<IHomeRouterFile>();
        builder.Services.AddSingleton<IHomeRouterFile>(new Forbidden());
        builder.Services.AddSingleton<IValidateOptions<NetworkOptions>>(new Forbidden());
        using WebApplication app = builder.Build();
        using var output = new StringWriter();

        await using AsyncServiceScope scope = app.Services.CreateAsyncScope();
        int exit = await scope.ServiceProvider.GetRequiredService<IMigrateCommand>().RunAsync(
            new MigrateArguments(database.Name, Compare: true), output, TestContext.Current.CancellationToken);

        Assert.True(exit == 0, output.ToString());
        Assert.Contains("No differences.", output.ToString(), StringComparison.Ordinal);
    }

    // The one stand-in for everything that must not be asked for: it fails the moment the host calls it.
    private sealed class Forbidden : IListenPlanner, IValidateOptions<SkyOptions>, IConfigureOptions<SkyOptions>,
        INetworkAdapters, IHomeRouterFile, IValidateOptions<NetworkOptions>
    {
        public ListenPlan Plan(string? urls) => throw new InvalidOperationException("The listen plan was asked for.");

        public ValidateOptionsResult Validate(string? name, SkyOptions options)
            => throw new InvalidOperationException("The sky options were validated.");

        public ValidateOptionsResult Validate(string? name, NetworkOptions options)
            => throw new InvalidOperationException("The network options were validated.");

        public IReadOnlyList<NetworkAdapter> List() => throw new InvalidOperationException("The adapters were listed.");

        public PhysicalAddress? ResolveGatewayMac(NetworkAdapter adapter) => throw new InvalidOperationException("The router was asked.");

        public void CheckFolder() => throw new InvalidOperationException("The folder of the router was checked.");

        public PhysicalAddress? Read() => throw new InvalidOperationException("The file of the router was read.");

        public void Write(PhysicalAddress mac) => throw new InvalidOperationException("The file of the router was written.");

        public void Configure(SkyOptions options) => throw new InvalidOperationException("The sky options were read.");
    }
}
