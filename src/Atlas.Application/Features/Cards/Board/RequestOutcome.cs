namespace Atlas.Application.Features.Cards.Board;

/// <summary>What a manual request for a check came to.</summary>
internal enum RequestOutcome
{
    /// <summary>The card is already waiting or being checked: nothing to do.</summary>
    AlreadyQueued,

    /// <summary>The daily cap has no room.</summary>
    NoRoom,

    /// <summary>A place is taken, the state is <c>pending</c>, the card is in the queue.</summary>
    Queued,

    /// <summary>
    /// The board already holds a newer version of the knowledge (a "more" was confirmed after the request read its version): nothing is
    /// taken or queued, the newer version has its own check.
    /// </summary>
    Stale,
}
