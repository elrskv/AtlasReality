namespace Atlas.Application.Features.Questions.Submissions;

/// <summary>How a transaction ended, as the primary database says it (<c>pg_xact_status</c>).</summary>
public enum CommitState
{
    /// <summary>The transaction is still running: its COMMIT may not have finished yet.</summary>
    InProgress,

    /// <summary>The transaction is committed: its rows are stored.</summary>
    Committed,

    /// <summary>The transaction was rolled back or never committed: nothing of it is stored.</summary>
    Aborted,

    /// <summary>The database does not know the id (too old or not yet given out).</summary>
    Unknown,
}
