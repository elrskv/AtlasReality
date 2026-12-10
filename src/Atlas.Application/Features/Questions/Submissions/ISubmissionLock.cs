namespace Atlas.Application.Features.Questions.Submissions;

/// <summary>
/// The numbers of submission that requests of this process are handling now (ADR 0010, addenda 1-3). It is not a cache and holds nothing
/// longer than a request: what is true about a submission is in the database. It waits for nothing itself; whoever needs to wait takes
/// the <see cref="SubmissionHold.Settled"/> task. It knows one process only: a second instance of the service needs a shared lock first.
/// </summary>
internal interface ISubmissionLock
{
    /// <summary>Takes the number if nobody holds it (phase checking), otherwise says what the holder is doing.</summary>
    /// <param name="id">The number of the submission.</param>
    SubmissionAttempt TryEnter(Guid id);

    /// <summary>What the holder of the number is doing; null when nobody holds it. Used by the lookup by number.</summary>
    /// <param name="id">The number of the submission.</param>
    SubmissionHold? Peek(Guid id);
}
