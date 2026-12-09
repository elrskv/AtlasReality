using Atlas.Application.Common.Persistence;
using Atlas.Domain.Codes;
using Microsoft.EntityFrameworkCore;

namespace Atlas.Application.Features.Questions;

/// <summary>Plain LINQ over the read context, so it stays in the slice (ADR 0008); no SQL by hand.</summary>
internal sealed class QuestionReader(IAtlasReadDb db) : IQuestionReader
{
    /// <inheritdoc />
    public async Task<QuestionView?> ReadAsync(int id, CancellationToken ct)
    {
        // AskedAt filters out suggestions: only an asked question can be read back.
        var question = await db.Questions
            .Where(q => q.Id == id && q.AskedAt != null)
            .Select(q => new { q.Id, q.Body, q.Answer, AskedAt = q.AskedAt!.Value })
            .SingleOrDefaultAsync(ct);
        if (question is null)
        {
            return null;
        }

        // A step without a knowledge (left by the probe for an unresolved name) is not a star: it is not shown.
        List<RouteStepView> route = await db.RouteSteps
            .Where(s => s.QuestionId == id && s.KnowledgeId != null)
            .OrderBy(s => s.Position)
            .Select(s => new RouteStepView(
                s.KnowledgeId!.Value,
                s.Knowledge!.Title,
                s.Reconciliation!.Said,
                s.Why ?? "",
                s.Reconciliation.Outcome))
            .ToListAsync(ct);

        // The suggestions are written together with the answer, so they are the first three children; a suggestion asked
        // again later is a new child with a larger id (clarification 6).
        List<string> next = await db.Questions
            .Where(q => q.ParentId == id)
            .OrderBy(q => q.Id)
            .Take(3)
            .Select(q => q.Body)
            .ToListAsync(ct);

        // Nothing is stored for verification of the answer yet, so it is the first rung (see QuestionView).
        return new QuestionView(question.Id, question.Body, question.Answer ?? "", Verification.AiCreated, route, next, question.AskedAt);
    }
}
