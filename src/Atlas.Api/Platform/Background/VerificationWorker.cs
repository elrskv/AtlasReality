using Atlas.Application.Features.Cards;
using Atlas.Infrastructure.Settings;
using MediatR;
using Microsoft.Extensions.Options;
using RescanCommand = Atlas.Application.Features.Cards.RescanCards.Command;
using VerifyCommand = Atlas.Application.Features.Cards.VerifyCard.Command;

namespace Atlas.Api.Platform.Background;

/// <summary>
/// The second pass of the cards (ADR 0011, spec B003, "Асинхронно"): takes a card from the queue, one at a time, and sends the command
/// that checks it. An entry point like an address: there is no logic here, the work is in the scenarios <c>RescanCards</c> and
/// <c>VerifyCard</c>, and the queue and the states belong to <c>Atlas.Application</c>, which this service sees only through
/// <see cref="IVerificationConsumer"/>. The <c>catch</c> of the loop is the one handler of the errors of the background, as the exception
/// handler is for a request: the error goes to the log whole and the loop goes on. An instance that cannot write has no queue and the
/// service ends at once.
/// </summary>
internal sealed partial class VerificationWorker(
    IVerificationConsumer consumer,
    IServiceScopeFactory scopes,
    IOptions<AtlasOptions> options,
    TimeProvider time,
    ILogger<VerificationWorker> logger) : BackgroundService
{
    /// <summary>How long the first scan waits before it asks again while the database does not answer.</summary>
    private static readonly TimeSpan RescanRetry = TimeSpan.FromSeconds(30);

    /// <inheritdoc />
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (options.Value.ForceDry)
        {
            LogOff(logger);
            return;
        }

        try
        {
            DateOnly day = await RescanAsync(stoppingToken);
            while (!stoppingToken.IsCancellationRequested)
            {
                day = await StepAsync(day, stoppingToken);
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
            // The service stops: the attempt in flight keeps its row, the queue is built again at the next start.
        }
    }

    // One turn of the loop: a card, or the change of the day, or nothing. Returns the day the loop now stands in.
    private async Task<DateOnly> StepAsync(DateOnly day, CancellationToken stopping)
    {
        try
        {
            // The day may have changed while the last check ran: with an empty queue the wait below would not end at that midnight, so
            // the change is looked for before the wait as well as after it. The day and the wait come from one reading of the clock: a
            // midnight between two readings would leave the loop in the old day waiting for the midnight after the new one.
            DateTimeOffset now = time.GetLocalNow();
            if (DayOf(now) != day)
            {
                return await RescanAsync(stopping);
            }

            VerificationTicket? ticket = await consumer.TakeAsync(UntilMidnight(now), stopping);
            DateOnly today = Today();
            if (today != day)
            {
                // A card taken on the border of the day goes back to the head of the queue, its place and state kept.
                if (ticket is { } taken)
                {
                    consumer.GiveBack(taken);
                }

                return await RescanAsync(stopping);
            }

            if (ticket is { } next)
            {
                await VerifyAsync(next, stopping);
            }
        }
        catch (OperationCanceledException) when (stopping.IsCancellationRequested)
        {
            throw;
        }
        catch (Exception exception)
        {
            LogLoopFailed(logger, exception);
        }

        return day;
    }

    private async Task VerifyAsync(VerificationTicket ticket, CancellationToken stopping)
    {
        try
        {
            await using AsyncServiceScope scope = scopes.CreateAsyncScope();
            await scope.ServiceProvider.GetRequiredService<ISender>()
                .Send(new VerifyCommand(ticket.KnowledgeId, ticket.DescriptionId), stopping);
        }
        finally
        {
            consumer.Complete(ticket);
        }
    }

    // At the start and at the change of the day; asks again every half a minute while the database is not there. Returns the day
    // that was scanned. The clock is read once for the scan: its day is the day the attempts are counted for, the day the board
    // takes as scanned and the day the loop stands in, so a midnight that comes while the scan runs is seen by the next turn of the
    // loop, which scans the new day (it would otherwise go without its automatic checks).
    private async Task<DateOnly> RescanAsync(CancellationToken stopping)
    {
        while (true)
        {
            try
            {
                DateTimeOffset now = time.GetLocalNow();
                await using AsyncServiceScope scope = scopes.CreateAsyncScope();
                int queued = await scope.ServiceProvider.GetRequiredService<ISender>().Send(new RescanCommand(now), stopping);
                LogRescanned(logger, queued);
                return DayOf(now);
            }
            catch (OperationCanceledException) when (stopping.IsCancellationRequested)
            {
                throw;
            }
            catch (Exception exception)
            {
                LogRescanFailed(logger, exception);
                await Task.Delay(RescanRetry, time, stopping);
            }
        }
    }

    private DateOnly Today() => DayOf(time.GetLocalNow());

    private static DateOnly DayOf(DateTimeOffset localNow) => DateOnly.FromDateTime(localNow.DateTime);

    // The time from the given local moment to the next local midnight: a wait for a card ends there, and the day is told apart from the
    // one before.
    private static TimeSpan UntilMidnight(DateTimeOffset localNow) => localNow.Date.AddDays(1) - localNow.DateTime;

    [LoggerMessage(Level = LogLevel.Information, Message = "The checks of the cards are off: this instance cannot write")]
    private static partial void LogOff(ILogger logger);

    [LoggerMessage(Level = LogLevel.Information, Message = "Scan of the cards: {Queued} put in the queue")]
    private static partial void LogRescanned(ILogger logger, int queued);

    [LoggerMessage(Level = LogLevel.Error, Message = "Scan of the cards failed; asking again in half a minute")]
    private static partial void LogRescanFailed(ILogger logger, Exception exception);

    [LoggerMessage(Level = LogLevel.Error, Message = "The background check of a card failed")]
    private static partial void LogLoopFailed(ILogger logger, Exception exception);
}
