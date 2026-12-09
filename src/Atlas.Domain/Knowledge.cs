using Atlas.Domain.Codes;

namespace Atlas.Domain;

/// <summary>
/// Knowledge: one row per thing that can be named. The id is issued once and never changes on a draft reload. Table <c>atlas.knowledge</c>.
/// </summary>
public sealed class Knowledge
{
    /// <summary>The knowledge number: issued once, never changes on a draft reload (section 31).</summary>
    public int Id { get; private set; }

    /// <summary>The name shown for the knowledge (Russian).</summary>
    public string Title { get; set; } = "";

    /// <summary>Where the knowledge came from (Wikipedia, AI, author).</summary>
    public KnowledgeOrigin Origin { get; set; }

    /// <summary>Kind of the knowledge; null where Wikidata is silent until the first visit (section 51).</summary>
    public KnowledgeKind? Kind { get; set; }

    /// <summary>How <see cref="Kind"/> was obtained; null when the kind is empty.</summary>
    public KindSource? KindSource { get; set; }

    /// <summary>
    /// Id of the Russian Wikipedia article; the key a draft reload uses to recognise the knowledge. Null for a knowledge outside
    /// the registry.
    /// </summary>
    public int? WikiPageId { get; set; }

    /// <summary>Numeric Wikidata item id (the part after Q), when known.</summary>
    public int? WikidataId { get; set; }

    /// <summary>The knowledge this one was merged into; null while it stands on its own.</summary>
    public int? MergedIntoId { get; set; }

    /// <summary>Navigation to <see cref="MergedIntoId"/>.</summary>
    public Knowledge? MergedInto { get; set; }

    /// <summary>The day the article disappeared from the dump; null while the article exists.</summary>
    public DateOnly? GoneAt { get; set; }

    /// <summary>Set by the database on insert.</summary>
    public DateTimeOffset CreatedAt { get; private set; }
}
