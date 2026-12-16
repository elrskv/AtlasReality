using Atlas.Application.Features.Cards.Board;
using Atlas.Application.Features.Stars;
using Atlas.Domain;

namespace Atlas.Application.Features.Cards;

/// <summary>
/// The daily cap of the checks. "Is there room" and "take the room" are one operation: the count of the attempts in the database and the
/// change of the memory are joined under one gate of the process, held for milliseconds and never while the AI thinks (plan B003,
/// "Дневной предел").
/// </summary>
internal interface IVerificationBudget
{
    /// <summary>
    /// Counts the attempts of the local day and, when there is room, takes a place for the version: the card is <c>pending</c>; else it
    /// is <c>deferred</c> and the next scan will pick it up.
    /// </summary>
    /// <param name="knowledgeId">The knowledge.</param>
    /// <param name="descriptionId">The version of the description just written.</param>
    /// <param name="ct">Cancels the count.</param>
    /// <returns><see cref="CardCheck.Pending"/> or <see cref="CardCheck.Deferred"/>.</returns>
    Task<CardCheck> ReserveAsync(int knowledgeId, int descriptionId, CancellationToken ct);

    /// <summary>The mark a request takes before it reads the current version (<see cref="ICheckBoard.Forgets"/>).</summary>
    long Mark { get; }

    /// <summary>A manual request: stale, already queued, no room, or a place and the queue.</summary>
    /// <param name="knowledgeId">The knowledge.</param>
    /// <param name="descriptionId">The current version of its description.</param>
    /// <param name="seen"><see cref="Mark"/> as it was before the version was read.</param>
    /// <param name="ct">Cancels the count.</param>
    Task<RequestOutcome> RequestAsync(int knowledgeId, int descriptionId, long seen, CancellationToken ct);

    /// <summary>
    /// Saves the row of the attempt and then lets the place go: from this moment the row counts instead of the place. The row appears in
    /// the count before the place goes, so that the cap is never passed (at worst the place is counted twice for an instant).
    /// </summary>
    /// <param name="attempt">The row of the attempt, not yet saved.</param>
    /// <param name="knowledgeId">The knowledge whose card is checked.</param>
    /// <param name="descriptionId">The version the attempt is for.</param>
    /// <param name="ct">Cancels the save.</param>
    /// <returns>
    /// True when the row is saved. False when the attempts of the day have already reached the cap (a safety net, the place is normally
    /// taken when the card is queued): nothing is saved and the place stays for the caller to settle.
    /// </returns>
    Task<bool> AttemptAsync(Generation attempt, int knowledgeId, int descriptionId, CancellationToken ct);

    /// <summary>The scan: the cards that are not yet <c>pending</c> take the room that is left, the newest first, the rest wait.</summary>
    /// <param name="newestFirst">The cards of the service, the newest first.</param>
    /// <param name="at">
    /// The moment of the scan: the attempts of its local day are counted and that day is the day the board has scanned. Null: now.
    /// </param>
    /// <param name="ct">Cancels the count.</param>
    /// <returns>How many cards were put in the queue.</returns>
    Task<int> RefillAsync(IReadOnlyList<QueuedCard> newestFirst, DateTimeOffset? at, CancellationToken ct);
}
