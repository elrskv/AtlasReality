using Atlas.Service.Domain.Codes;

namespace Atlas.Service.Domain;

/// <summary>One AI call. Everything produced by it points here: description, links, claims, reconciliation, answer to a question. Table <c>atlas.generation</c>.</summary>
public sealed class Generation
{
    public int Id { get; private set; }

    public GenerationPurpose Purpose { get; set; }

    public string Model { get; set; } = "";

    public string? PromptVersion { get; set; }

    public int? KnowledgeId { get; set; }

    public Knowledge? Knowledge { get; set; }

    public DateTimeOffset StartedAt { get; private set; }

    public int? DurationMs { get; set; }

    public string? RawOutput { get; set; }
}
