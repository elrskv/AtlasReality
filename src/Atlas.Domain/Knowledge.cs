using Atlas.Service.Domain.Codes;

namespace Atlas.Service.Domain;

/// <summary>Knowledge: one row per thing that can be named. The id is issued once and never changes on a draft reload. Table <c>atlas.knowledge</c>.</summary>
public sealed class Knowledge
{
    public int Id { get; private set; }

    public string Title { get; set; } = "";

    public KnowledgeOrigin Origin { get; set; }

    public KnowledgeKind? Kind { get; set; }

    public KindSource? KindSource { get; set; }

    public int? WikiPageId { get; set; }

    public int? WikidataId { get; set; }

    public int? MergedIntoId { get; set; }

    public Knowledge? MergedInto { get; set; }

    public DateOnly? GoneAt { get; set; }

    public DateTimeOffset CreatedAt { get; private set; }
}
