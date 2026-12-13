using Atlas.Application.Common.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace Atlas.Application.Features.Cards;

/// <inheritdoc />
internal sealed partial class CommitOutcome(IServiceScopeFactory scopes, TimeProvider time, ILogger<CommitOutcome> logger) : ICommitOutcome
{
    /// <inheritdoc />
    public async Task<bool> DescriptionExistsAsync(int descriptionId, CancellationToken stopping)
    {
        while (true)
        {
            try
            {
                await using AsyncServiceScope scope = scopes.CreateAsyncScope();
                IAtlasDb db = scope.ServiceProvider.GetRequiredService<IAtlasDb>();
                return await db.Descriptions.AsNoTracking().AnyAsync(d => d.Id == descriptionId, stopping);
            }
            catch (Exception exception) when (exception is not OperationCanceledException && TransientFault.Is(exception))
            {
                LogRereadFailed(logger, descriptionId, exception);
                await Task.Delay(CardDeadline.Reread, time, stopping);
            }
        }
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "Reading description {DescriptionId} after a lost commit failed; trying again")]
    private static partial void LogRereadFailed(ILogger logger, int descriptionId, Exception exception);
}
