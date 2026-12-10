using Atlas.Domain;
using Atlas.Domain.Codes;
using Microsoft.EntityFrameworkCore;

namespace Atlas.Application.Features.Questions;

/// <summary>
/// How an asked question is read back as <see cref="QuestionView"/>: the one projection of <c>GET /api/questions/{id}</c> and of the
/// lookup by the number of a submission, which differ only in the database they read (the reading entrance, the primary one).
/// </summary>
public static class QuestionProjection
{
    /// <summary>The asked question with its route and next questions, or null when there is no such asked question.</summary>
    /// <param name="questions">The questions of the database to read.</param>
    /// <param name="steps">The route steps of the same database.</param>
    /// <param name="id">The question number.</param>
    /// <param name="ct">Cancels the reads.</param>
    public static async Task<QuestionView?> ReadAsync(
        IQueryable<Question> questions, IQueryable<RouteStep> steps, int id, CancellationToken ct)
    {
        // AskedAt filters out suggestions: only an asked question can be read back.
        var head = await questions
            .Where(q => q.Id == id && q.AskedAt != null)
            .Select(q => new { q.Id, q.Body, q.Answer, AskedAt = q.AskedAt!.Value })
            .SingleOrDefaultAsync(ct);
        if (head is null)
        {
            return null;
        }

        List<RouteStepView> route = await ReadRouteAsync(steps, id, ct);
        List<string> next = await ReadNextAsync(questions, id, ct);
        // Nothing is stored for verification of the answer yet, so it is the first rung (see QuestionView).
        return new QuestionView(head.Id, head.Body, head.Answer ?? "", Verification.AiCreated, route, next, head.AskedAt);
    }

    private static Task<List<RouteStepView>> ReadRouteAsync(IQueryable<RouteStep> steps, int id, CancellationToken ct)
    {
        // A step without a knowledge (left by the probe for an unresolved name) is not a star: it is not shown.
        return steps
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

    private static Task<List<string>> ReadNextAsync(IQueryable<Question> questions, int id, CancellationToken ct)
    {
        // The suggestions are written together with the answer, so they are the first three children; a suggestion asked
        // again later is a new child with a larger id (clarification 6).
        return questions
            .Where(q => q.ParentId == id)
            .OrderBy(q => q.Id)
            .Take(3)
            .Select(q => q.Body)
            .ToListAsync(ct);
    }
}
