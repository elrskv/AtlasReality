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
}
