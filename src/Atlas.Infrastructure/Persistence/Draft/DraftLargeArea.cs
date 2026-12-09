namespace Atlas.Infrastructure.Persistence.Draft;

/// <summary>One of the large areas (probe 020). Table <c>draft.large_area</c>, read only.</summary>
public sealed class DraftLargeArea
{
    public string Code { get; init; } = "";

    public short Position { get; init; }

    public string Name { get; init; } = "";

    public string NameEn { get; init; } = "";
}
