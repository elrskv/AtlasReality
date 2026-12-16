using Atlas.Application.Features.Cards;
using Atlas.Application.Features.Cards.Board;
using Atlas.Application.Features.Stars;
using Atlas.Domain;

namespace Atlas.Tests.Infrastructure.Gates;

/// <summary>The budget of the checks with <see cref="GateHooks.BeforeReserve"/>: a test holds a card before it asks for a place.</summary>
internal sealed class BudgetSpy(IVerificationBudget inner, GateHooks hooks) : IVerificationBudget
{
    public async Task<CardCheck> ReserveAsync(int knowledgeId, int descriptionId, CancellationToken ct)
    {
        if (hooks.BeforeReserve is { } before)
        {
            await before();
        }

        return await inner.ReserveAsync(knowledgeId, descriptionId, ct);
    }

    public long Mark => inner.Mark;

    public async Task<RequestOutcome> RequestAsync(int knowledgeId, int descriptionId, long seen, CancellationToken ct)
    {
        if (hooks.BeforeRequest is { } before)
        {
            await before();
        }

        return await inner.RequestAsync(knowledgeId, descriptionId, seen, ct);
    }

    public async Task<bool> AttemptAsync(Generation attempt, int knowledgeId, int descriptionId, CancellationToken ct)
    {
        if (hooks.BeforeAttempt is { } before)
        {
            await before();
        }

        bool taken = await inner.AttemptAsync(attempt, knowledgeId, descriptionId, ct);
        if (taken && hooks.AfterAttempt is { } after)
        {
            await after();
        }

        return taken;
    }

    public Task<int> RefillAsync(IReadOnlyList<QueuedCard> newestFirst, DateTimeOffset? at, CancellationToken ct) =>
        inner.RefillAsync(newestFirst, at, ct);
}
