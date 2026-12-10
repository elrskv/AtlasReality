using Atlas.Application.Features.Questions;
using Atlas.Application.Features.Questions.Submissions;
using Atlas.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Atlas.Infrastructure.Readers;

/// <summary>
/// Finds the question written with a number of submission, on the primary database (the write context), without tracking: a retry must
/// see exactly what was committed, and the reading entrance of ADR 0002 is meant for a replica (spec B001, clarification 17).
/// </summary>
internal sealed class SubmissionReader(AtlasDbContext db) : ISubmissionReader
{
    /// <inheritdoc />
    public async Task<SubmittedQuestion?> FindAsync(Guid id, CancellationToken ct)
    {
        var written = await db.Questions
            .AsNoTracking()
            .Where(q => q.SubmissionId == id && q.AskedAt != null)
            .Select(q => new { q.Id, q.SubmissionFingerprint })
            .SingleOrDefaultAsync(ct);
        if (written is null)
        {
            return null;
        }

        // The route and the next questions belong to the same committed transaction as the row, so they are all there.
        QuestionView? view = await QuestionProjection.ReadAsync(
            db.Questions.AsNoTracking(), db.RouteSteps.AsNoTracking(), written.Id, ct);
        return view is null ? null : new SubmittedQuestion(written.SubmissionFingerprint ?? "", view);
    }
}
