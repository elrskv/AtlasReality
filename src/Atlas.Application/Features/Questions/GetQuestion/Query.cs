using Atlas.Application.Common.Errors;
using Atlas.Application.Common.Messaging;
using Atlas.Application.Common.Persistence;

namespace Atlas.Application.Features.Questions.GetQuestion;

/// <summary>An asked question with its answer, route and next questions.</summary>
/// <param name="Id">The question id.</param>
public sealed record Query(int Id) : IQuery<QuestionView>;

/// <summary>Handler of <see cref="Query"/>: the shared projection over the read context, so it stays in the slice (ADR 0008).</summary>
internal sealed class Handler(IAtlasReadDb db) : IQueryHandler<Query, QuestionView>
{
    /// <summary>Reads the question with its route and next questions, or says there is none.</summary>
    /// <param name="query">Which question.</param>
    /// <param name="ct">Cancels the reads.</param>
    /// <exception cref="NotFoundException">There is no such asked question.</exception>
    public async Task<QuestionView> Handle(Query query, CancellationToken ct)
    {
        return await QuestionProjection.ReadAsync(db.Questions, db.RouteSteps, query.Id, ct)
            ?? throw new NotFoundException(MessageKey.QuestionMissing.With(query.Id));
    }
}
