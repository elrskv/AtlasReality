namespace Atlas.Domain;

/// <summary>Log of draft reloads: what arrived and what changed in the knowledge registry. Table <c>atlas.draft_load</c>.</summary>
public sealed class DraftLoad
{
    /// <summary>Database-issued key of the log row.</summary>
    public int Id { get; private set; }

    /// <summary>Name of the Wikipedia dump that was loaded.</summary>
    public string DumpName { get; set; } = "";

    /// <summary>When the reload ran; set by the database.</summary>
    public DateTimeOffset LoadedAt { get; private set; }

    /// <summary>Number of articles that arrived.</summary>
    public int Articles { get; set; }

    /// <summary>Number of names that arrived.</summary>
    public int Names { get; set; }

    /// <summary>Number of link candidates that arrived.</summary>
    public int Candidates { get; set; }

    /// <summary>Knowledge rows created by this reload.</summary>
    public int KnowledgeNew { get; set; }

    /// <summary>Knowledge rows whose article disappeared in this dump.</summary>
    public int KnowledgeGone { get; set; }

    /// <summary>Knowledge rows whose article came back after being gone.</summary>
    public int KnowledgeBack { get; set; }

    /// <summary>Knowledge rows recognised by the article id whose title changed.</summary>
    public int Renamed { get; set; }
}
