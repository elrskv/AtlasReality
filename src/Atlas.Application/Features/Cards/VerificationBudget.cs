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
    public Task<RequestOutcome> RequestAsync(int knowledgeId, int descriptionId, CancellationToken ct) =>
        UnderGateAsync(() => RequestInGateAsync(knowledgeId, descriptionId, ct), ct);

    /// <inheritdoc />
    public Task<bool> AttemptAsync(Generation attempt, int descriptionId, CancellationToken ct) =>
        UnderGateAsync(() => AttemptInGateAsync(attempt, descriptionId, ct), ct);

    /// <inheritdoc />
    public Task<int> RefillAsync(IReadOnlyList<QueuedCard> newestFirst, CancellationToken ct) =>
        UnderGateAsync(() => RefillInGateAsync(newestFirst, ct), ct);

    private async Task<CardCheck> ReserveInGateAsync(int knowledgeId, int descriptionId, CancellationToken ct)
    {
        int attempts = await AttemptsTodayAsync(ct);
        bool room = board.Reserve(knowledgeId, descriptionId, attempts, options.Value.DailyCap);
        return room ? CardCheck.Pending : CardCheck.Deferred;
    }

    private async Task<RequestOutcome> RequestInGateAsync(int knowledgeId, int descriptionId, CancellationToken ct)
    {
        int attempts = await AttemptsTodayAsync(ct);
        return board.Request(knowledgeId, descriptionId, attempts, options.Value.DailyCap);
    }

    // The row is saved first and the place goes second: for an instant both count, which only makes the cap stricter, never looser.
    private async Task<bool> AttemptInGateAsync(Generation attempt, int descriptionId, CancellationToken ct)
    {
        // The hard check of the cap, in the same step as the save: the attempts of the day are counted under the gate.
        if (await AttemptsTodayAsync(ct) >= options.Value.DailyCap)
        {
            return false;
        }

        db.Generations.Add(attempt);
        await db.SaveChangesAsync(ct);
        board.Attempted(descriptionId);
        return true;
    }

    private async Task<int> RefillInGateAsync(IReadOnlyList<QueuedCard> newestFirst, CancellationToken ct)
    {
        int attempts = await AttemptsTodayAsync(ct);
        return board.Refill(newestFirst, attempts, options.Value.DailyCap);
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

    // The attempts of the local day [midnight, midnight + 1 day) by the clock of the service: the same clock that stamps the row of an
    // attempt, so the count and the border of the day agree. Only the checks the service made count, not the calls of the probe.
    private async Task<int> AttemptsTodayAsync(CancellationToken ct)
    {
        DateTime today = time.GetLocalNow().Date;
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
