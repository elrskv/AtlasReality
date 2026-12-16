using Atlas.Application.Features.Questions;
using Atlas.Application.Features.Questions.Submissions;
using Atlas.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Npgsql;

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

    /// <inheritdoc />
    // Raw SQL: EF Core has no API for the status of a transaction. pg_xact_status is null for an id the server does not know; the id goes
    // as a parameter (bigint) and is turned into xid8 through text.
    public async Task<CommitState> StatusAsync(long transactionId, CancellationToken ct)
    {
        string status;
        try
        {
            status = await db.Database
                .SqlQuery<string>(
                    $"SELECT coalesce(pg_xact_status(({transactionId})::text::xid8)::text, 'unknown') AS \"Value\"")
                .SingleAsync(ct);
        }
        catch (PostgresException exception) when (exception.SqlState == PostgresErrorCodes.InvalidParameterValue)
        {
            // "transaction ID ... is in the future": the server crashed before the WAL of the transaction was flushed and gives the
            // number out again (probe 031, TD-36). The server does not know it: nothing of it is stored. The text of the message may be
            // in the server's language, so the code decides; in this query nothing else raises it.
            return CommitState.Unknown;
        }

        return status switch
        {
            "in progress" => CommitState.InProgress,
            "committed" => CommitState.Committed,
            "aborted" => CommitState.Aborted,
            "unknown" => CommitState.Unknown,
            // Not one of the documented answers: an error, so the caller asks again instead of reading once and letting the number go.
            _ => throw new InvalidOperationException($"pg_xact_status answered '{status}'."),
        };
    }
}
