namespace Atlas.Infrastructure.Persistence.Draft;

/// <summary>An article link from one knowledge to another: a candidate for a link. Table <c>draft.candidate</c>, read only.</summary>
public sealed class DraftCandidate
{
    /// <summary>The knowledge whose article holds the link.</summary>
    public int FromId { get; init; }

    /// <summary>The knowledge the link leads to.</summary>
    public int ToId { get; init; }

    /// <summary>
/// Where in the article the link stands: 1 lead, 2 infobox or template, 3 body (the lead weighs most in draft.first_ways,
/// probe 018).
/// </summary>
    public short Place { get; init; }

    /// <summary>Reader transitions per month; null means fewer than ten.</summary>
    public int? Clicks { get; init; }
}
