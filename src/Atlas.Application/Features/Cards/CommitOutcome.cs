using Atlas.Application.Common.Persistence;
using Atlas.Application.Features.Questions.Submissions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace Atlas.Application.Features.Cards;

/// <inheritdoc />
internal sealed partial class CommitOutcome(IServiceScopeFactory scopes, TimeProvider time, ILogger<CommitOutcome> logger) : ICommitOutcome
{
    /// <inheritdoc />
    public Task<bool> DescriptionExistsAsync(int descriptionId, CancellationToken stopping) =>
        AskAsync(db => db.Descriptions.AsNoTracking().AnyAsync(d => d.Id == descriptionId, stopping), descriptionId, stopping);

    /// <inheritdoc />
    public Task<bool> DescriptionOfGenerationExistsAsync(int generationId, CancellationToken stopping) =>
        AskAsync(db => db.Descriptions.AsNoTracking().AnyAsync(d => d.GenerationId == generationId, stopping), generationId, stopping);

    /// <inheritdoc />
    public async Task<bool> GenerationWrittenAsync(int generationId, long? transactionId, CancellationToken stopping)
    {
        if (transactionId is not { } transaction)
        {
            // WriteTransaction always gives an id; an empty one means COMMIT was never sent: nothing is stored.
            return false;
        }

        // Counted in total, not reset by a failed read or "in progress": once "committed" is seen, each read without the row is evidence.
        int committedUnseen = 0;
        while (true)
        {
            try
            {
                (bool seen, CommitState state) = await LookAsync(generationId, transaction, stopping);
                if (seen || state is CommitState.Aborted or CommitState.Unknown)
                {
                    return seen;
                }

                if (state == CommitState.Committed && ++committedUnseen >= QuestionDeadline.CommittedUnseenReads)
                {
                    return false;
                }
            }
            catch (Exception exception) when (!stopping.IsCancellationRequested)
            {
                LogRereadFailed(logger, generationId, exception);
            }

            await Task.Delay(CardDeadline.Reread, time, stopping);
        }
    }

    // One look, in a scope of its own: the row first - a visible row is a commit, whatever the status says - then the transaction.
    private async Task<(bool Seen, CommitState State)> LookAsync(int generationId, long transaction, CancellationToken stopping)
    {
        await using AsyncServiceScope scope = scopes.CreateAsyncScope();
        IAtlasDb db = scope.ServiceProvider.GetRequiredService<IAtlasDb>();
        if (await db.Generations.AsNoTracking().AnyAsync(g => g.Id == generationId, stopping))
        {
            return (true, CommitState.Committed);
        }

        ISubmissionReader reader = scope.ServiceProvider.GetRequiredService<ISubmissionReader>();
        return (false, await reader.StatusAsync(transaction, stopping));
    }

    private async Task<bool> AskAsync(Func<IAtlasDb, Task<bool>> read, int number, CancellationToken stopping)
    {
        while (true)
        {
            try
            {
                await using AsyncServiceScope scope = scopes.CreateAsyncScope();
                return await read(scope.ServiceProvider.GetRequiredService<IAtlasDb>());
            }
            catch (Exception exception) when (exception is not OperationCanceledException && TransientFault.Is(exception))
            {
                LogRereadFailed(logger, number, exception);
                await Task.Delay(CardDeadline.Reread, time, stopping);
            }
        }
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "Reading what a write {Number} stored after a lost commit failed; trying again")]
    private static partial void LogRereadFailed(ILogger logger, int number, Exception exception);
}
