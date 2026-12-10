using Atlas.Application.Common.Errors;
using Atlas.Application.Common.Messaging;

namespace Atlas.Application.Features.Stars.GetKnowledge;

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
