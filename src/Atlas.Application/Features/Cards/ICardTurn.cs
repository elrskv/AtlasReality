namespace Atlas.Application.Features.Cards;

/// <summary>
/// What the write of a card and the write of a "more" do alike around their own work: the time limit that starts at once, the merge of
/// the knowledge, the lock of the card, and the letting go of the lock whatever happens (plan B003, decision 3).
/// </summary>
internal interface ICardTurn
{
    /// <summary>
    /// Runs <paramref name="body"/> for the knowledge the number leads to, under the lock of its card. The limit of 190 seconds starts
    /// before the first read of the database.
    /// </summary>
    /// <typeparam name="T">What the body returns.</typeparam>
    /// <param name="id">The number the author asked for; a merged knowledge is the one it went into.</param>
    /// <param name="body">The work under the lock: gets the number after the merges and a token that the limit and the stop cancel.</param>
    /// <param name="ct">The token of the application stopping.</param>
    /// <exception cref="Atlas.Application.Common.Errors.NotFoundException">There is no such knowledge.</exception>
    /// <exception cref="Atlas.Application.Common.Errors.CardInProgressException">A card or a "more" of it is being written.</exception>
    /// <exception cref="Atlas.Application.Common.Errors.AiTimeoutException">The limit ran out and the service is not stopping.</exception>
    Task<T> RunAsync<T>(int id, Func<int, CancellationToken, Task<T>> body, CancellationToken ct);

    /// <summary>
    /// The same as <see cref="RunAsync{T}"/> for the search for proposed links: the lock is taken as <c>Proposing</c>.
    /// </summary>
    /// <typeparam name="T">What the body returns.</typeparam>
    /// <param name="id">The number the author asked for; a merged knowledge is the one it went into.</param>
    /// <param name="body">The work under the lock: gets the number after the merges and a token that the limit and the stop cancel.</param>
    /// <param name="ct">The token of the application stopping.</param>
    /// <exception cref="Atlas.Application.Common.Errors.NotFoundException">There is no such knowledge.</exception>
    /// <exception cref="Atlas.Application.Common.Errors.CardInProgressException">A card or a "more" of it is being written.</exception>
    /// <exception cref="Atlas.Application.Common.Errors.LinksInProgressException">Links of it are being searched for.</exception>
    /// <exception cref="Atlas.Application.Common.Errors.AiTimeoutException">The limit ran out and the service is not stopping.</exception>
    Task<T> RunLinksAsync<T>(int id, Func<int, CancellationToken, Task<T>> body, CancellationToken ct);
}
