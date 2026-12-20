namespace Atlas.Application.Features.Cards.Board;

/// <summary>What holds the lock of a knowledge now.</summary>
internal enum CardMode
{
    /// <summary>Nobody.</summary>
    None,

    /// <summary>A visible write of a card or a "more": <c>cardWriting</c> is true.</summary>
    Writing,

    /// <summary>A trial write: it excludes another write but is not seen by the reader.</summary>
    DryWriting,

    /// <summary>The write of proposed links: <c>linksWriting</c> is true.</summary>
    Proposing,

    /// <summary>The short write of a check.</summary>
    Applying,
}
