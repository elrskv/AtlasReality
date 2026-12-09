namespace Atlas.Domain;

/// <summary>
/// Opened stars: one row per knowledge, written on the first entry (section 52); the trail itself lives in the session.
/// Table <c>atlas.visit</c>.
/// </summary>
public sealed class Visit
{
    /// <summary>bigint as in the baseline schema.</summary>
    public long Id { get; private set; }

    /// <summary>The knowledge that was entered.</summary>
    public int KnowledgeId { get; set; }

    /// <summary>Navigation to <see cref="KnowledgeId"/>.</summary>
    public Knowledge? Knowledge { get; set; }

    /// <summary>When the star was first entered; set by the database.</summary>
    public DateTimeOffset VisitedAt { get; private set; }

    /// <summary>The star the author came from; null when the session trail was empty.</summary>
    public int? FromKnowledgeId { get; set; }

    /// <summary>Navigation to <see cref="FromKnowledgeId"/>.</summary>
    public Knowledge? FromKnowledge { get; set; }

    /// <summary>The link the author followed, when the flight went along a link.</summary>
    public int? ViaLinkId { get; set; }

    /// <summary>Navigation to <see cref="ViaLinkId"/>.</summary>
    public Link? ViaLink { get; set; }

    /// <summary>The question whose route the star was entered from, if any.</summary>
    public int? QuestionId { get; set; }

    /// <summary>Navigation to <see cref="QuestionId"/>.</summary>
    public Question? Question { get; set; }
}
