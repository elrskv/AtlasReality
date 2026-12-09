namespace Atlas.Service.Domain;

/// <summary>Log of draft reloads: what arrived and what changed in the knowledge registry. Table <c>atlas.draft_load</c>.</summary>
public sealed class DraftLoad
{
    public int Id { get; private set; }

    public string DumpName { get; set; } = "";

    public DateTimeOffset LoadedAt { get; private set; }

    public int Articles { get; set; }

    public int Names { get; set; }

    public int Candidates { get; set; }

    public int KnowledgeNew { get; set; }

    public int KnowledgeGone { get; set; }

    public int KnowledgeBack { get; set; }

    public int Renamed { get; set; }
}
