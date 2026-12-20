namespace Atlas.Application.Features.Cards.Board;

/// <summary>The lock of the card of one knowledge: one write at a time, the write of a check waits its turn (plan B003).</summary>
internal interface ICardLock
{
    /// <summary>
    /// The write of a card or a "more", a command of the author: refused at once when another one is being written (spec B003,
    /// clarification 2); waits only behind the short write of a check.
    /// </summary>
    /// <param name="knowledgeId">The knowledge.</param>
    /// <param name="visible">False for a trial run: it takes the lock but <c>cardWriting</c> stays false.</param>
    /// <param name="ct">Cancels the wait.</param>
    /// <exception cref="Atlas.Application.Common.Errors.CardInProgressException">A card or a "more" is being written.</exception>
    Task<CardHold> EnterWritingAsync(int knowledgeId, bool visible, CancellationToken ct);

    /// <summary>
    /// The search for proposed links, a command of the author: refused at once when a card or a "more" is being written
    /// (<see cref="Atlas.Application.Common.Errors.CardInProgressException"/>) or links are being searched for
    /// (<see cref="Atlas.Application.Common.Errors.LinksInProgressException"/>); waits only behind the short write of a check.
    /// </summary>
    /// <param name="knowledgeId">The knowledge.</param>
    /// <param name="ct">Cancels the wait.</param>
    Task<CardHold> EnterProposingAsync(int knowledgeId, CancellationToken ct);

    /// <summary>The write of a check: waits for a card or a "more" being written, and for the writes before it.</summary>
    /// <param name="knowledgeId">The knowledge.</param>
    /// <param name="ct">Cancels the wait.</param>
    Task<CardHold> EnterApplyingAsync(int knowledgeId, CancellationToken ct);
}
