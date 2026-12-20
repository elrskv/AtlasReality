namespace Atlas.Application.Features.Cards;

/// <summary>
/// What a write of a card does when the confirmation of its commit is lost: it reads the primary database in a scope of its own, since
/// the connection of the request is under suspicion, to learn whether the rows were stored (spec B003, "Фиксация"; as a question does
/// with its number of submission).
/// </summary>
internal interface ICommitOutcome
{
    /// <summary>
    /// Whether the description with this number is in the database. Asks again every second while the database does not answer
    /// (a fault of the connection) until it does or the service stops.
    /// </summary>
    /// <param name="descriptionId">The number of the description the write saved.</param>
    /// <param name="stopping">The token of the service stopping: it ends the waiting.</param>
    /// <exception cref="OperationCanceledException">The service is stopping.</exception>
    /// <returns>True when the commit was made.</returns>
    Task<bool> DescriptionExistsAsync(int descriptionId, CancellationToken stopping);

    /// <summary>
    /// Whether a description written by the call with this number is in the database: what the write of a check asks, since the number of
    /// its description is not known to it until the commit. Waits like <see cref="DescriptionExistsAsync"/>.
    /// </summary>
    /// <param name="generationId">The number of the row of the attempt that the new description belongs to.</param>
    /// <param name="stopping">The token of the service stopping: it ends the waiting.</param>
    /// <exception cref="OperationCanceledException">The service is stopping.</exception>
    /// <returns>True when the commit was made.</returns>
    Task<bool> DescriptionOfGenerationExistsAsync(int generationId, CancellationToken stopping);

    /// <summary>
    /// Whether the row of the call with this number is in the database, told by how the transaction ended (ADR 0010, addendum 3,
    /// item 1): what the write of proposed links asks, since it has no description to look for. Once a second, until an outcome or the
    /// stopping of the service: the row is seen - written; the transaction is in progress - wait (its commit may still be finishing);
    /// aborted, unknown to the database or no number at all - not written; committed but the row unseen - wait, for at most
    /// <c>QuestionDeadline.CommittedUnseenReads</c> reads, then not written. A read that fails is repeated.
    /// </summary>
    /// <param name="generationId">The number of the row of the call that the write saved.</param>
    /// <param name="transactionId">The id of the transaction on the server, from <c>CommitOutcomeUnknownException</c>; may be null.</param>
    /// <param name="stopping">The token of the service stopping: it ends the waiting.</param>
    /// <exception cref="OperationCanceledException">The service is stopping.</exception>
    /// <returns>True when the commit was made.</returns>
    Task<bool> GenerationWrittenAsync(int generationId, long? transactionId, CancellationToken stopping);
}
