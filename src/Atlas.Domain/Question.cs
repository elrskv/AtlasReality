namespace Atlas.Service.Domain;

/// <summary>The author's question and its short answer. Follow-up questions suggested after an answer live here too. Table <c>atlas.question</c>.</summary>
public sealed class Question
{
    public int Id { get; private set; }

    public string Body { get; set; } = "";

    public string? Answer { get; set; }

    public int? GenerationId { get; set; }

    public Generation? Generation { get; set; }

    public int? ParentId { get; set; }

    public Question? Parent { get; set; }

    public DateTimeOffset CreatedAt { get; private set; }

    public DateTimeOffset? AskedAt { get; set; }
}
