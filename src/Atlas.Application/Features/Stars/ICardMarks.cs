namespace Atlas.Application.Features.Stars;

/// <summary>
/// What the service keeps in memory about the card of a knowledge for the reader: whether it is being written and the state of the
/// second pass per version of the description. Not a cache: nothing here can be read from the database (standard §9).
/// </summary>
public interface ICardMarks
{
    /// <summary>The marks of one knowledge, taken in one step so that they agree with each other.</summary>
    /// <param name="knowledgeId">The knowledge number.</param>
    CardMarksSnapshot Read(int knowledgeId);
}

/// <summary>The marks of one knowledge at one moment.</summary>
/// <param name="Version">Grows with every change of the marks of the service; two equal versions mean nothing changed between.</param>
/// <param name="Writing">A visible write of the card (a card or a "more") is in progress.</param>
/// <param name="Checks">The state of the second pass by number of the description version; only the versions that have one.</param>
/// <param name="Scanned">The first rescan after the start is done.</param>
public sealed record CardMarksSnapshot(long Version, bool Writing, IReadOnlyDictionary<int, CardCheck> Checks, bool Scanned)
{
    /// <summary>Nothing is written, no state is kept, the first rescan is done.</summary>
    public static CardMarksSnapshot Quiet { get; } = new(0, false, new Dictionary<int, CardCheck>(), true);
}
