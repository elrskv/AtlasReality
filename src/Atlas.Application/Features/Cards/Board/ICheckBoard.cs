using Atlas.Application.Features.Stars;

namespace Atlas.Application.Features.Cards.Board;

/// <summary>
/// The states of the second pass, the places of the daily cap and the queue: every change of state and every enqueue goes through here
/// (plan B003, "Правила состояний"). A state belongs to a version of the description; an old attempt never touches a newer version.
/// Only the newest committed version of a knowledge holds a state, a place or a queue entry; the table of the transitions and the
/// invariants are in the summary of <c>CardBoard</c>. Every operation names the knowledge, so the board finds its work without a search.
/// </summary>
internal interface ICheckBoard
{
    /// <summary>The gate that joins "is there room" and "take the room" (<c>VerificationBudget</c>); held for ms.</summary>
    SemaphoreSlim Gate { get; }

    /// <summary>
    /// One step, for a version written and not yet committed: <c>pending</c> when the newest version of the knowledge is queued (its
    /// place is taken over at the commit) or when attempts today plus places taken are below the cap (a place is taken); else
    /// <c>deferred</c>. Nothing is queued before <see cref="Confirm"/>, and the queued older version is not taken meanwhile.
    /// </summary>
    /// <param name="knowledgeId">The knowledge.</param>
    /// <param name="descriptionId">The version of the description just written.</param>
    /// <param name="attemptsToday">Rows of attempts today in the database.</param>
    /// <param name="cap">The daily cap.</param>
    /// <returns>True when the version is <c>pending</c>.</returns>
    bool Reserve(int knowledgeId, int descriptionId, int attemptsToday, int cap);

    /// <summary>
    /// The write is over without a known commit: the state and the place of the version go, the older version is as it was. A version
    /// the board has learnt as committed meanwhile (it was read as current) stays.
    /// </summary>
    /// <param name="knowledgeId">The knowledge.</param>
    /// <param name="descriptionId">The version.</param>
    void Withdraw(int knowledgeId, int descriptionId);

    /// <summary>The commit is known: <c>pending</c> goes to the queue, the older versions of the knowledge are forgotten.</summary>
    /// <param name="knowledgeId">The knowledge.</param>
    /// <param name="descriptionId">The version committed.</param>
    /// <returns>
    /// The state the version has now, which may differ from what <see cref="Reserve"/> answered: a place may have come meanwhile (a
    /// check handed it over, a place was freed, a new day began). Null when the board keeps no state for the version.
    /// </returns>
    CardCheck? Confirm(int knowledgeId, int descriptionId);

    /// <summary>
    /// How many times the board has forgotten a knowledge whose work was done; a request reads it before it reads the current version.
    /// </summary>
    long Forgets { get; }

    /// <summary>
    /// A manual request, one step: stale (a newer version is known, or the board forgot some knowledge after the read), already queued,
    /// no room, or a place + <c>pending</c> + the queue. The version was read as current, so the board learns it as committed; a
    /// version whose write has not confirmed it yet is queued at once.
    /// </summary>
    /// <param name="knowledgeId">The knowledge.</param>
    /// <param name="descriptionId">Its current version.</param>
    /// <param name="attemptsToday">Rows of attempts today in the database.</param>
    /// <param name="cap">The daily cap.</param>
    /// <param name="seen"><see cref="Forgets"/> as it was before the read of the version; null when the read is known to be fresh.</param>
    RequestOutcome Request(int knowledgeId, int descriptionId, int attemptsToday, int cap, long? seen = null);

    /// <summary>
    /// A check found its version replaced: the current version it read is committed and is learnt, the checked version's state goes,
    /// and its place is handed to the current version when that one waits for room - even before the write of the current version has
    /// confirmed it.
    /// </summary>
    /// <param name="knowledgeId">The knowledge.</param>
    /// <param name="descriptionId">The version the check was for.</param>
    /// <param name="currentId">The current version the check read, newer than <paramref name="descriptionId"/>.</param>
    void Superseded(int knowledgeId, int descriptionId, int currentId);

    /// <summary>The row of the attempt is committed: the place goes, from now on the row counts.</summary>
    /// <param name="knowledgeId">The knowledge.</param>
    /// <param name="descriptionId">The version the attempt is for.</param>
    void Attempted(int knowledgeId, int descriptionId);

    /// <summary>
    /// The row of an attempt may or may not be written (its save broke, or the answer of the database was lost): the board no longer
    /// knows the attempts of the day and gives no free room out until it is told a count read from the database. The doubt stays with
    /// the check of the version until it ends: its place is free then and is not handed over, whatever is counted meanwhile.
    /// </summary>
    /// <param name="knowledgeId">The knowledge.</param>
    /// <param name="descriptionId">The version the attempt is for.</param>
    void Doubt(int knowledgeId, int descriptionId);

    /// <summary>
    /// The attempts of the day were counted in the database under the gate, with no operation of a card (an attempt counts them
    /// before it saves its row): the board is told, and gives free room out by this count.
    /// </summary>
    /// <param name="attemptsToday">Rows of attempts today in the database.</param>
    /// <param name="cap">The daily cap.</param>
    void Counted(int attemptsToday, int cap);

    /// <summary>
    /// The outcome of a check for the version: <c>failed</c>, <c>deferred</c> or null (forget the state); the place goes. It never
    /// creates a state: a version that was forgotten stays forgotten.
    /// </summary>
    /// <param name="knowledgeId">The knowledge.</param>
    /// <param name="descriptionId">The version.</param>
    /// <param name="state">The new state; null forgets it.</param>
    void Settle(int knowledgeId, int descriptionId, CardCheck? state);

    /// <summary>
    /// The check of a version is committed: its state and its place go, and the version it wrote (<c>ai_verified</c>) becomes the
    /// newest the board knows for the knowledge, so that a request that read the checked version is stale.
    /// </summary>
    /// <param name="knowledgeId">The knowledge.</param>
    /// <param name="descriptionId">The version that was checked.</param>
    /// <param name="verifiedId">The version the check wrote.</param>
    void Verified(int knowledgeId, int descriptionId, int verifiedId);

    /// <summary>
    /// A rescan, one step: the queue, the places and what is in flight stay. Each card read is first resolved to the newest version the
    /// board knows for its knowledge; then the cards that are not yet <c>pending</c>, and the deferred ones the board has, take the
    /// room that is left, the newest version first, and the rest become <c>deferred</c>. Marks the first rescan as done.
    /// </summary>
    /// <param name="newestFirst">The cards of the service as the database gave them, the newest first.</param>
    /// <param name="attemptsToday">Rows of attempts today in the database.</param>
    /// <param name="cap">The daily cap.</param>
    /// <param name="day">
    /// The local day the attempts were counted for: the day the board has scanned. When the clock of the board is already in another
    /// day, no free room is given out by this scan. Null: the day of the clock of the board.
    /// </param>
    /// <returns>How many of the cards read were put in the queue.</returns>
    int Refill(IReadOnlyList<QueuedCard> newestFirst, int attemptsToday, int cap, DateOnly? day = null);
}
