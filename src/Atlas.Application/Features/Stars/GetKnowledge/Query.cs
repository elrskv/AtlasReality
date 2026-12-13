using Atlas.Application.Common.Errors;
using Atlas.Application.Common.Messaging;

namespace Atlas.Application.Features.Stars.GetKnowledge;

/// <summary>Scenario 3: a knowledge with its kind, areas, article start, ways, fog and card.</summary>
/// <param name="Id">The knowledge number.</param>
public sealed record Query(int Id) : IQuery<KnowledgeView>;

/// <summary>Handler of <see cref="Query"/>: reads through <see cref="IKnowledgeReader"/>.</summary>
internal sealed class Handler(IKnowledgeReader reader) : IQueryHandler<Query, KnowledgeView>
{
    /// <summary>Reads the knowledge or says there is none.</summary>
    /// <param name="query">Which knowledge.</param>
    /// <param name="ct">Cancels the reads.</param>
    /// <exception cref="NotFoundException">There is no such knowledge.</exception>
    public async Task<KnowledgeView> Handle(Query query, CancellationToken ct) =>
        await reader.ReadAsync(query.Id, ct) ?? throw new NotFoundException(MessageKey.KnowledgeMissing.With(query.Id));
}
