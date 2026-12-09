using Atlas.Application.Common.Messaging;

namespace Atlas.Application.Features.Stars.GetKnowledge;

internal sealed class Handler(IKnowledgeReader reader) : IQueryHandler<Query, KnowledgeView?>
{
    public Task<KnowledgeView?> Handle(Query query, CancellationToken ct) => reader.ReadAsync(query.Id, ct);
}
