namespace Atlas.Domain;

/// <summary>The author's trail: where they went, when and from where. The sky shows only this. Table <c>atlas.visit</c>.</summary>
public sealed class Visit
{
    /// <summary>Database-issued key of the visit (the trail grows fastest, hence bigint).</summary>
    public long Id { get; private set; }

    /// <summary>The knowledge that was entered.</summary>
    public int KnowledgeId { get; set; }

    /// <summary>Navigation to <see cref="KnowledgeId"/>.</summary>
    public Knowledge? Knowledge { get; set; }

    /// <summary>When the star was first entered; set by the database.</summary>
    public DateTimeOffset VisitedAt { get; private set; }

    /// <summary>The knowledge the author flew from; null for a first star of a route.</summary>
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
