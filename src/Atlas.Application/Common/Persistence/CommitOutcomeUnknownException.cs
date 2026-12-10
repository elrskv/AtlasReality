namespace Atlas.Application.Common.Persistence;

/// <summary>
/// The commit of a write transaction failed in a way that does not say whether the rows were stored: the confirmation may have been lost
/// on the connection (spec B001, clarification 17). Whoever holds a number of submission re-reads the database to learn the outcome.
/// </summary>
/// <param name="inner">What the database driver reported.</param>
public sealed class CommitOutcomeUnknownException(Exception inner)
    : Exception("The outcome of the commit is unknown: the confirmation was lost or the commit failed.", inner);
