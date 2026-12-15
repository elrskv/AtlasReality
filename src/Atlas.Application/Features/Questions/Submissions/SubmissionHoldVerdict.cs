using Atlas.Application.Common.Errors;

namespace Atlas.Application.Features.Questions.Submissions;

/// <summary>
/// What a request is told when it meets a number that another request holds (spec B001, clarifications 17 and 31): the answer comes from
/// the entry of the lock alone. Used by a repeat that found the number held and by a repeat whose first read of the database failed.
/// </summary>
internal static class SubmissionHoldVerdict
{
    /// <summary>The refusal for a holder that executes now: 409 for the same command, 422 for another.</summary>
    /// <param name="hold">What the holder is doing.</param>
    /// <param name="form">The command of the repeat.</param>
    /// <returns>The exception to throw; null when the holder is only checking and nothing can be said yet.</returns>
    public static Exception? Of(SubmissionHold hold, SubmissionForm form)
    {
        if (hold.Phase != SubmissionPhase.Executing)
        {
            return null;
        }

        bool same = SubmissionFingerprint.Matches(hold.Fingerprint, form);
        return same ? new QuestionInProgressException() : new SubmissionMismatchException();
    }
}
