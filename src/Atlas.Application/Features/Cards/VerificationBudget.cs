using Atlas.Application.Common.Persistence;
using Atlas.Application.Features.Cards.Board;
using Atlas.Application.Features.Stars;
using Atlas.Domain;
using Atlas.Domain.Codes;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace Atlas.Application.Features.Cards;

/// <inheritdoc />
internal sealed class VerificationBudget(IAtlasDb db, ICheckBoard board, IOptions<VerificationOptions> options, TimeProvider time)
    : IVerificationBudget
{
    /// <inheritdoc />
    public Task<CardCheck> ReserveAsync(int knowledgeId, int descriptionId, CancellationToken ct) =>
        UnderGateAsync(() => ReserveInGateAsync(knowledgeId, descriptionId, ct), ct);

    /// <inheritdoc />
    public long Mark => board.Forgets;

    /// <inheritdoc />
    public Task<RequestOutcome> RequestAsync(int knowledgeId, int descriptionId, long seen, CancellationToken ct) =>
        UnderGateAsync(() => RequestInGateAsync(knowledgeId, descriptionId, seen, ct), ct);

    /// <inheritdoc />
    public Task<bool> AttemptAsync(Generation attempt, int knowledgeId, int descriptionId, CancellationToken ct) =>
        UnderGateAsync(() => AttemptInGateAsync(attempt, knowledgeId, descriptionId, ct), ct);

    /// <inheritdoc />
    public Task<int> RefillAsync(IReadOnlyList<QueuedCard> newestFirst, DateTimeOffset? at, CancellationToken ct) =>
        UnderGateAsync(() => RefillInGateAsync(newestFirst, at, ct), ct);

    private async Task<CardCheck> ReserveInGateAsync(int knowledgeId, int descriptionId, CancellationToken ct)
    {
        int attempts = await AttemptsTodayAsync(time.GetUtcNow(), ct);
        bool room = board.Reserve(knowledgeId, descriptionId, attempts, options.Value.DailyCap);
        return room ? CardCheck.Pending : CardCheck.Deferred;
    }

    private async Task<RequestOutcome> RequestInGateAsync(int knowledgeId, int descriptionId, long seen, CancellationToken ct)
    {
        int attempts = await AttemptsTodayAsync(time.GetUtcNow(), ct);
        return board.Request(knowledgeId, descriptionId, attempts, options.Value.DailyCap, seen);
    }

    // The row is saved first and the place goes second: for an instant both count, which only makes the cap stricter, never looser.
    private async Task<bool> AttemptInGateAsync(Generation attempt, int knowledgeId, int descriptionId, CancellationToken ct)
    {
        // One reading of the clock inside the gate dates the row and bounds the day the cap is counted for: a move of the clock past
        // midnight while the attempt waited for the gate cannot put the row in one day and count the cap of another.
        DateTimeOffset now = time.GetUtcNow();

        // The hard check of the cap, in the same step as the save: the attempts of the day are counted under the gate.
        // The count is fresh, so the board hears it: after an attempt whose write was not known it is sure of the day again.
        int attempts = await AttemptsTodayAsync(now, ct);
        board.Counted(attempts, options.Value.DailyCap);
        if (attempts >= options.Value.DailyCap)
        {
            return false;
        }

        // The database keeps microseconds; the clock of the service has more, and the border of the day must see the same instant.
        attempt.StartedAt = new DateTimeOffset(now.Ticks - (now.Ticks % 10), now.Offset);
        db.Generations.Add(attempt);
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch
        {
            // The row may be there all the same (the answer of the database was lost): the board must not count the day by what
            // it knew. The check fails by the exception; its place is not given to another card until the day is counted again.
            board.Doubt(knowledgeId, descriptionId);
            throw;
        }

        board.Attempted(knowledgeId, descriptionId);
        return true;
    }

    // One moment for the whole scan: the attempts are counted for its local day and the board takes that day as scanned. A midnight
    // that comes meanwhile leaves the board unsure of the new day, and the sender, who stands in the same old day, scans again.
    private async Task<int> RefillInGateAsync(IReadOnlyList<QueuedCard> newestFirst, DateTimeOffset? at, CancellationToken ct)
    {
        DateTimeOffset now = at ?? time.GetUtcNow();
        int attempts = await AttemptsTodayAsync(now, ct);
        var day = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(now, time.LocalTimeZone).Date);
        return board.Refill(newestFirst, attempts, options.Value.DailyCap, day);
    }

    private async Task<T> UnderGateAsync<T>(Func<Task<T>> work, CancellationToken ct)
    {
        await board.Gate.WaitAsync(ct);
        try
        {
            return await work();
        }
        finally
        {
            board.Gate.Release();
        }
    }

    // The attempts of the local day [midnight, midnight + 1 day) of the given moment by the clock of the service: the same reading that
    // stamps the row of an attempt, so the count and the border of the day agree. Only the checks the service made count, not the calls
    // of the probe.
    private async Task<int> AttemptsTodayAsync(DateTimeOffset now, CancellationToken ct)
    {
        DateTime today = TimeZoneInfo.ConvertTime(now, time.LocalTimeZone).Date;
        TimeZoneInfo zone = time.LocalTimeZone;
        // In UTC: the database takes only that offset.
        DateTimeOffset start = new DateTimeOffset(today, zone.GetUtcOffset(today)).ToUniversalTime();
        DateTime next = today.AddDays(1);
        DateTimeOffset end = new DateTimeOffset(next, zone.GetUtcOffset(next)).ToUniversalTime();
        return await db.Generations
            .AsNoTracking()
            .CountAsync(
                g => g.Purpose == GenerationPurpose.Verify
                    && g.PromptVersion!.StartsWith(PromptVersions.Verify)
                    && g.StartedAt >= start
                    && g.StartedAt < end,
                ct);
    }
}
