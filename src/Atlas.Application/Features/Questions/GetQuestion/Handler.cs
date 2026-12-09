using Atlas.Application.Common.Messaging;
using Atlas.Application.Common.Persistence;

namespace Atlas.Application.Features.Questions.GetQuestion;

internal sealed class Handler(IAtlasReadDb db) : IQueryHandler<Query, QuestionView?>
{
    public Task<QuestionView?> Handle(Query query, CancellationToken ct) => QuestionReader.ReadAsync(db, query.Id, ct);
}
