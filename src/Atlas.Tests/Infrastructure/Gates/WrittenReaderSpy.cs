using Atlas.Application.Features.Cards;
using Atlas.Application.Features.Stars;

namespace Atlas.Tests.Infrastructure.Gates;

/// <summary>The reader of the answer of a write with <see cref="GateHooks.BeforeWrittenRead"/>: a test makes the reading fail.</summary>
internal sealed class WrittenReaderSpy(IWrittenKnowledgeReader inner, GateHooks hooks) : IWrittenKnowledgeReader
{
    public async Task<KnowledgeView> ReadAsync(int id, int? exceptGeneration, CancellationToken ct)
    {
        if (hooks.BeforeWrittenRead is { } before)
        {
            await before();
        }

        KnowledgeView read = await inner.ReadAsync(id, exceptGeneration, ct);
        if (hooks.AfterWrittenRead is { } after)
        {
            await after();
        }

        return read;
    }
}
