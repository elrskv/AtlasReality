using Atlas.Application.Common.Persistence;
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
