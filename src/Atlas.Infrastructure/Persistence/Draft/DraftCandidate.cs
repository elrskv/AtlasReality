namespace Atlas.Infrastructure.Persistence.Draft;

/// <summary>An article link from one knowledge to another: a candidate for a link. Table <c>draft.candidate</c>, read only.</summary>
public sealed class DraftCandidate
{
    /// <summary>The knowledge whose article holds the link.</summary>
    public int FromId { get; init; }

    /// <summary>The knowledge the link leads to.</summary>
    public int ToId { get; init; }

    /// <summary>Order of the link in the text of the article (the first ones are the first ways, probe 018).</summary>
    public short Place { get; init; }

    /// <summary>How often readers followed the link; null when unknown.</summary>
    public int? Clicks { get; init; }
}
