namespace Atlas.Infrastructure.Persistence.Draft;

/// <summary>An article link from one knowledge to another: a candidate for a link. Table <c>draft.candidate</c>, read only.</summary>
public sealed class DraftCandidate
{
    public int FromId { get; init; }

    public int ToId { get; init; }

    public short Place { get; init; }

    public int? Clicks { get; init; }
}
