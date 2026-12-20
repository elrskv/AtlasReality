using Atlas.Application.Common.Errors;
using Atlas.Application.Common.Persistence;
using Atlas.Application.Common.Pipeline;
using Atlas.Application.Features.Cards.Board;
using Microsoft.EntityFrameworkCore;

namespace Atlas.Application.Features.Cards;

/// <inheritdoc />
internal sealed class CardTurn(IAtlasDb db, ICardLock locks, WriteMode mode, TimeProvider time) : ICardTurn
{
    // A merge chain is followed at most this far: a cycle made by mistake in merged_into_id must not hang a request.
    private const int MaxMergeHops = 8;

    /// <inheritdoc />
    public Task<T> RunAsync<T>(int id, Func<int, CancellationToken, Task<T>> body, CancellationToken ct) =>
        RunAsync(id, body, EnterCardAsync, ct);

    /// <inheritdoc />
    public Task<T> RunLinksAsync<T>(int id, Func<int, CancellationToken, Task<T>> body, CancellationToken ct) =>
        RunAsync(id, body, locks.EnterProposingAsync, ct);

    // A trial run takes the lock too, but nobody sees it written.
    private Task<CardHold> EnterCardAsync(int knowledgeId, CancellationToken ct) => locks.EnterWritingAsync(knowledgeId, !mode.IsDry, ct);

    private async Task<T> RunAsync<T>(
        int id, Func<int, CancellationToken, Task<T>> body, Func<int, CancellationToken, Task<CardHold>> enter, CancellationToken ct)
    {
        // The limit first, before any read: the 190 seconds are counted from the moment the request is accepted. It cancels what is
        // left to do, never a commit that has begun (the body passes no token to the commit).
        using var deadline = new CancellationTokenSource(CardDeadline.Total, time);
        using var linked = CancellationTokenSource.CreateLinkedTokenSource(ct, deadline.Token);
        try
        {
            int knowledgeId = await FollowMergesAsync(id, linked.Token);
            await using CardHold hold = await enter(knowledgeId, linked.Token);
            return await body(knowledgeId, linked.Token);
        }
        catch (OperationCanceledException) when (deadline.IsCancellationRequested && !ct.IsCancellationRequested)
        {
            // Nothing is written: the body rolls back. The same code as an AI that did not answer.
            throw new AiTimeoutException();
        }
    }

    private async Task<int> FollowMergesAsync(int id, CancellationToken ct)
    {
        int? current = id;
        int found = 0;
        for (int hop = 0; hop <= MaxMergeHops; hop++)
        {
            var row = await db.Knowledge
                .AsNoTracking()
                .Where(k => k.Id == current)
                .Select(k => new { k.Id, k.MergedIntoId })
                .SingleOrDefaultAsync(ct);
            if (row is null)
            {
                return found == 0 ? throw new NotFoundException(MessageKey.KnowledgeMissing.With(id)) : found;
            }

            found = row.Id;
            if (row.MergedIntoId is not { } into)
            {
                return found;
            }

            current = into;
        }

        return found;
    }
}
