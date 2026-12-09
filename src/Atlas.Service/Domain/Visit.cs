namespace Atlas.Service.Domain;

/// <summary>The author's trail: where they went, when and from where. The sky shows only this. Table <c>atlas.visit</c>.</summary>
public sealed class Visit
{
    public long Id { get; private set; }

    public int KnowledgeId { get; set; }

    public DateTimeOffset VisitedAt { get; private set; }

    public int? FromKnowledgeId { get; set; }

    public int? ViaLinkId { get; set; }

    public int? QuestionId { get; set; }
}
