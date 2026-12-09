using Atlas.Application.Common.Messaging;
using Atlas.Application.Common.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Atlas.Application.Features.Questions.ListQuestions;

internal sealed class Handler(IAtlasReadDb db) : IQueryHandler<Query, IReadOnlyList<QuestionSummary>>
{
    public async Task<IReadOnlyList<QuestionSummary>> Handle(Query query, CancellationToken ct) => await db.Questions
        .Where(q => q.AskedAt != null)
        .OrderByDescending(q => q.AskedAt)
        .ThenByDescending(q => q.Id)
        .Skip((query.Page - 1) * query.Size)
        .Take(query.Size)
        .Select(q => new QuestionSummary(q.Id, q.Body, q.AskedAt!.Value))
        .ToListAsync(ct);
}
