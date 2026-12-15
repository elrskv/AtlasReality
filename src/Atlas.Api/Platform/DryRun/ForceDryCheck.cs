using Atlas.Infrastructure.Persistence;
using Atlas.Infrastructure.Settings;
using Microsoft.Extensions.Options;

namespace Atlas.Api.Platform.DryRun;

/// <summary>
/// An instance with <c>Atlas:ForceDry=true</c> starts only on a copy of the database (spec B001, clarification 28, criterion 17). The
/// mark is read in <see cref="IHostedLifecycleService.StartingAsync"/>, which runs before <c>StartAsync</c> of any service, so before
/// the server listens: a refused instance has served no request. A database without the mark, or a mark that cannot be read, stops the
/// host with an exception after a line in the log, as a wrong setting does.
/// </summary>
internal sealed partial class ForceDryCheck(IOptions<AtlasOptions> options, IDatabaseCopy copy, ILogger<ForceDryCheck> logger)
    : IHostedLifecycleService
{
    /// <inheritdoc />
    public async Task StartingAsync(CancellationToken cancellationToken)
    {
        AtlasOptions settings = options.Value;
        if (!settings.ForceDry)
        {
            return;
        }

        bool isCopy;
        try
        {
            isCopy = await copy.IsCopyAsync(cancellationToken);
        }
        catch (Exception exception) when (exception is not OperationCanceledException)
        {
            LogUnreadable(logger, settings.Db.Database, exception);
            throw new InvalidOperationException(
                $"Atlas:ForceDry is on and the mark of a copy cannot be read from database {settings.Db.Database}.", exception);
        }

        if (!isCopy)
        {
            LogNotCopy(logger, settings.Db.Database);
            throw new InvalidOperationException(
                $"Atlas:ForceDry is on and database {settings.Db.Database} is not a copy made by New-Copy.ps1: the service stops.");
        }
    }

    /// <inheritdoc />
    public Task StartAsync(CancellationToken cancellationToken) => Task.CompletedTask;

    /// <inheritdoc />
    public Task StartedAsync(CancellationToken cancellationToken) => Task.CompletedTask;

    /// <inheritdoc />
    public Task StoppingAsync(CancellationToken cancellationToken) => Task.CompletedTask;

    /// <inheritdoc />
    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;

    /// <inheritdoc />
    public Task StoppedAsync(CancellationToken cancellationToken) => Task.CompletedTask;

    [LoggerMessage(
        Level = LogLevel.Critical,
        Message = "Atlas:ForceDry is on, but database {Database} has no mark of a copy (made by New-Copy.ps1): the service does not start")]
    private static partial void LogNotCopy(ILogger logger, string database);

    [LoggerMessage(
        Level = LogLevel.Critical,
        Message = "Atlas:ForceDry is on, but the mark of a copy cannot be read from database {Database}: the service does not start")]
    private static partial void LogUnreadable(ILogger logger, string database, Exception exception);
}
