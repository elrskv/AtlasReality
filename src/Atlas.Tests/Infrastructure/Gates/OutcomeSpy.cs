using Atlas.Application.Features.Cards;

namespace Atlas.Tests.Infrastructure.Gates;

/// <summary>
/// The reading of the outcome of a lost commit with <see cref="GateHooks.BeforeOutcomeRead"/>: a test makes the reading fail.
/// </summary>
internal sealed class OutcomeSpy(ICommitOutcome inner, GateHooks hooks) : ICommitOutcome
{
    public async Task<bool> DescriptionExistsAsync(int descriptionId, CancellationToken stopping)
    {
        await BeforeAsync();
        return await inner.DescriptionExistsAsync(descriptionId, stopping);
    }

    public async Task<bool> DescriptionOfGenerationExistsAsync(int generationId, CancellationToken stopping)
    {
        await BeforeAsync();
        return await inner.DescriptionOfGenerationExistsAsync(generationId, stopping);
    }

    public async Task<bool> GenerationWrittenAsync(int generationId, long? transactionId, CancellationToken stopping)
    {
        await BeforeAsync();
        return await inner.GenerationWrittenAsync(generationId, transactionId, stopping);
    }

    private Task BeforeAsync() => hooks.BeforeOutcomeRead is { } before ? before() : Task.CompletedTask;
}
