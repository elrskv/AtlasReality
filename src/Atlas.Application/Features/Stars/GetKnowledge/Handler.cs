using Atlas.Application.Common.Errors;
using Atlas.Application.Common.Messaging;

namespace Atlas.Application.Features.Stars.GetKnowledge;

internal sealed class Handler(IKnowledgeReader reader) : IQueryHandler<Query, KnowledgeView>
{
    public async Task<KnowledgeView> Handle(Query query, CancellationToken ct) =>
        await reader.ReadAsync(query.Id, ct) ?? throw new NotFoundException($"Знания {query.Id} нет.");
}
