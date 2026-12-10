using Atlas.Application.Common.Errors;
using Atlas.Application.Common.Messaging;
using Atlas.Application.Common.Persistence;
using Atlas.Domain.Codes;
using Microsoft.EntityFrameworkCore;

namespace Atlas.Application.Features.Questions.GetQuestion;

/// <summary>Handler of <see cref="Query"/>: plain LINQ over the read context, so it stays in the slice (ADR 0008).</summary>
internal sealed class Handler(IAtlasReadDb db) : IQueryHandler<Query, QuestionView>
{
    /// <summary>Reads the question with its route and next questions, or says there is none.</summary>
    /// <param name="query">Which question.</param>
    /// <param name="ct">Cancels the reads.</param>
    /// <exception cref="NotFoundException">There is no such asked question.</exception>
    public async Task<QuestionView> Handle(Query query, CancellationToken ct)
    {
        // AskedAt filters out suggestions: only an asked question can be read back.
        var question = await db.Questions
            .Where(q => q.Id == query.Id && q.AskedAt != null)
            .Select(q => new { q.Id, q.Body, q.Answer, AskedAt = q.AskedAt!.Value })
            .SingleOrDefaultAsync(ct) ?? throw new NotFoundException(MessageKey.QuestionMissing.With(query.Id));
        List<RouteStepView> route = await ReadRouteAsync(query.Id, ct);
        List<string> next = await ReadNextAsync(query.Id, ct);

        // Nothing is stored for verification of the answer yet, so it is the first rung (see QuestionView).
        return new QuestionView(question.Id, question.Body, question.Answer ?? "", Verification.AiCreated, route, next, question.AskedAt);
    }

    private Task<List<RouteStepView>> ReadRouteAsync(int id, CancellationToken ct)
    {
        // A step without a knowledge (left by the probe for an unresolved name) is not a star: it is not shown.
        return db.RouteSteps
            .Where(s => s.QuestionId == id && s.KnowledgeId != null)
            .OrderBy(s => s.Position)
            .Select(s => new RouteStepView(
                s.KnowledgeId!.Value,
                s.Knowledge!.Title,
                s.Reconciliation!.Said,
                s.Why ?? "",
                s.Reconciliation.Outcome))
            .ToListAsync(ct);
    }

    private Task<List<string>> ReadNextAsync(int id, CancellationToken ct)
    {
        // The suggestions are written together with the answer, so they are the first three children; a suggestion asked
        // again later is a new child with a larger id (clarification 6).
        return db.Questions
            .Where(q => q.ParentId == id)
            .OrderBy(q => q.Id)
            .Take(3)
            .Select(q => q.Body)
            .ToListAsync(ct);
    }
}
