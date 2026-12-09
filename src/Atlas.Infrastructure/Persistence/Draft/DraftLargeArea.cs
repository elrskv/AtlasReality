namespace Atlas.Infrastructure.Persistence.Draft;

/// <summary>One of the large areas (probe 020). Table <c>draft.large_area</c>, read only.</summary>
public sealed class DraftLargeArea
{
    /// <summary>Stable code of the area.</summary>
    public string Code { get; init; } = "";

    /// <summary>Order in which areas are listed.</summary>
    public short Position { get; init; }

    /// <summary>Name in Russian.</summary>
    public string Name { get; init; } = "";

    /// <summary>Name in English.</summary>
    public string NameEn { get; init; } = "";
}
