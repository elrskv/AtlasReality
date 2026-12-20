using Atlas.Application.Features.Cards.Board;

namespace Atlas.Tests.Infrastructure.Gates;

/// <summary>The lock of the cards with hooks before a request asks for it: a test holds a request just before the lock.</summary>
internal sealed class CardLockSpy(ICardLock inner, GateHooks hooks) : ICardLock
{
    public async Task<CardHold> EnterWritingAsync(int knowledgeId, bool visible, CancellationToken ct)
    {
        if (hooks.BeforeCardLock is { } before)
        {
            await before(knowledgeId, ct);
        }

        return await inner.EnterWritingAsync(knowledgeId, visible, ct);
    }

    public async Task<CardHold> EnterProposingAsync(int knowledgeId, CancellationToken ct)
    {
        if (hooks.BeforeCardLock is { } before)
        {
            await before(knowledgeId, ct);
        }

        return await inner.EnterProposingAsync(knowledgeId, ct);
    }

    public async Task<CardHold> EnterApplyingAsync(int knowledgeId, CancellationToken ct)
    {
        if (hooks.BeforeApplying is { } before)
        {
            await before(knowledgeId, ct);
        }

        return await inner.EnterApplyingAsync(knowledgeId, ct);
    }
}
