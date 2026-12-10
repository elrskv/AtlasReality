using Atlas.Infrastructure.Settings;
using Microsoft.Extensions.Options;

namespace Atlas.Api.Platform.Network;

/// <summary>
/// One line in the log after the service has started: which database it writes to and whether it can write at all. The first line of a
/// manual check on a running instance is read from here (plan of B002, Network). Not registered under the build of the OpenAPI
/// description (<see cref="BuildMode"/>); the <c>migrate</c> mode never starts the host, so it never runs there either.
/// </summary>
internal sealed partial class StartupReport(
    IOptions<AtlasOptions> options, IHostApplicationLifetime lifetime, ILogger<StartupReport> logger) : IHostedService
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
        // Stage 2 adds here, to the same line: the home address, the address for the phone, the fingerprint of the root, the MAC.
        LogStarted(logger, settings.Db.Database, settings.ForceDry);
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "Atlas service started: database {Database}, ForceDry {ForceDry}")]
    private static partial void LogStarted(ILogger logger, string database, bool forceDry);
}
