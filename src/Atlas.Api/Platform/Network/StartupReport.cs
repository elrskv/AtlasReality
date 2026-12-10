using Atlas.Infrastructure.Network;
using Atlas.Infrastructure.Settings;
using Microsoft.Extensions.Options;

namespace Atlas.Api.Platform.Network;

/// <summary>
/// The lines in the log after the service has started: which database it writes to and whether it can write at all, and where it
/// listens: the home address and the address for the phone, the MAC of the router found, or why the home address is not used. The
/// first line of a manual check on a running instance is read from here (plan of B002, Network). Not registered under the build of the
/// OpenAPI description (<see cref="BuildMode"/>); the <c>migrate</c> mode never starts the host, so it never runs there either.
/// </summary>
internal sealed partial class StartupReport(
    IOptions<AtlasOptions> options, ListenPlan plan, IHostApplicationLifetime lifetime, ILogger<StartupReport> logger) : IHostedService
{
    /// <summary>Registers the report unless the OpenAPI description is being built.</summary>
    /// <param name="services">The service collection of the host.</param>
    public static IServiceCollection AddAtlasStartupReport(IServiceCollection services)
        => BuildMode.IsDescriptionBuild ? services : services.AddHostedService<StartupReport>();

    /// <inheritdoc />
    public Task StartAsync(CancellationToken cancellationToken)
    {
        // After the server is up: the line says the service is ready, not that it is starting.
        lifetime.ApplicationStarted.Register(Report);
        return Task.CompletedTask;
    }

    /// <inheritdoc />
    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;

    private void Report()
    {
        AtlasOptions settings = options.Value;
        LogStarted(logger, settings.Db.Database, settings.ForceDry);
        foreach (string warning in plan.Warnings)
        {
            LogWarning(logger, warning);
        }

        if (plan.Home is { } home)
        {
            // The address the phone opens: the one thing the author needs from the log (spec B002, Behaviour).
            string address = home.Address.ToString();
            string phoneUrl = $"http://{address}:{plan.Port}";
            string router = RouterMac.Format(home.RouterMac);
            LogHome(logger, address, phoneUrl, router);
        }
        else
        {
            LogLoopbackOnly(logger, plan.Port);
        }
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "Atlas service started: database {Database}, ForceDry {ForceDry}")]
    private static partial void LogStarted(ILogger logger, string database, bool forceDry);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Home network: {Warning}")]
    private static partial void LogWarning(ILogger logger, string warning);

    [LoggerMessage(
        Level = LogLevel.Information,
        Message = "Home network: home address {HomeAddress}, address for the phone {PhoneUrl}, router MAC {RouterMac}")]
    private static partial void LogHome(ILogger logger, string homeAddress, string phoneUrl, string routerMac);

    [LoggerMessage(Level = LogLevel.Information, Message = "Home network: not used, listening on http://127.0.0.1:{Port} only")]
    private static partial void LogLoopbackOnly(ILogger logger, int port);
}
