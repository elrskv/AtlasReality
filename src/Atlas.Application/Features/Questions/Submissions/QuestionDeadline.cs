namespace Atlas.Application.Features.Questions.Submissions;

/// <summary>The times that govern the handling of a question (spec B001, clarifications 17 and 26).</summary>
internal static class QuestionDeadline
{
    /// <summary>
    /// The whole handling of a question, from the moment the request is accepted: the AI gets up to 180 seconds, the rest is the
    /// reconciliation and the write. The sky waits 200 seconds from sending (F001), so it is still waiting when this one runs out.
    /// </summary>
    public static readonly TimeSpan Total = TimeSpan.FromSeconds(190);

    /// <summary>
    /// How long a request waits for a submission that is only being checked: one read of the database, so more means the database is slow.
    /// </summary>
    public static readonly TimeSpan CheckingWait = TimeSpan.FromSeconds(5);

    /// <summary>The pause between two reads of the database while the outcome of a commit is unknown.</summary>
    public static readonly TimeSpan Reread = TimeSpan.FromSeconds(1);

    /// <summary>
    /// How many reads in a row may find a transaction committed and its question still not there before it counts as not written
    /// (TD-36, probe 031). A committed row is visible to the next snapshot at once; one that stays unseen belongs to a transaction lost
    /// in a crash of the server whose number another transaction took again. Letting the number go is safe: the unique index keeps a
    /// second question from being written, and a collision is answered as a repeat (ADR 0010, addendum 1, item 2).
    /// </summary>
    public const int CommittedUnseenReads = 3;

    /// <summary>The name of the unique index on the number of the submission (migration QuestionSubmission).</summary>
    public const string SubmissionIndex = "ix_question_submission_id";
}
