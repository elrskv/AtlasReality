using Atlas.Application.Common.Errors;
using Atlas.Application.Common.Messaging;
using Atlas.Application.Features.Questions.Submissions;

namespace Atlas.Application.Features.Questions.GetQuestionBySubmission;

/// <summary>The question that was asked with this number of submission: how the sky finds its answer after a dropped connection.</summary>
/// <param name="SubmissionId">The number the sky sent as <c>Idempotency-Key</c>.</param>
public sealed record Query(Guid SubmissionId) : IQuery<QuestionView>;

/// <summary>
/// Handler of <see cref="Query"/>: the lock first, then the database, so the move from "being written" to "written" is never a 404
/// (spec B001, clarification 17: the lock is let go after the commit). It reads the primary database through the reader, not through the
/// reading entrance.
/// </summary>
internal sealed class Handler(ISubmissionLock locks, ISubmissionReader reader, TimeProvider time) : IQueryHandler<Query, QuestionView>
{
    /// <summary>Returns the question written with the number, or says it is being written, or that there is none.</summary>
    /// <param name="query">The number of the submission.</param>
    /// <param name="ct">Cancels the wait and the reads.</param>
    /// <exception cref="QuestionInProgressException">The question is being written now.</exception>
    /// <exception cref="NotFoundException">No question has the number; a later look may find one (the request may be on its
    /// way).</exception>
    public async Task<QuestionView> Handle(Query query, CancellationToken ct)
    {
        using var wait = new SubmissionWait(time, ct);
        while (true)
        {
            SubmissionHold? hold = locks.Peek(query.SubmissionId);
            if (hold is null)
            {
                // Nobody is writing it: what the database has is the answer; a commit always comes before the lock is let go.
                SubmittedQuestion? written = await reader.FindAsync(query.SubmissionId, ct);
                return written?.View ?? throw new NotFoundException(MessageKey.SubmissionMissing.With());
            }

            if (hold.Phase == SubmissionPhase.Executing || !await wait.SettledAsync(hold.Settled))
            {
                throw new QuestionInProgressException();
            }
        }
    }
}
