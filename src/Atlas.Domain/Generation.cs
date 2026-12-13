using Atlas.Domain.Codes;

namespace Atlas.Domain;

/// <summary>
/// One AI call. Everything produced by it points here: description, links, claims, reconciliation, answer to a question. Table
/// <c>atlas.generation</c>.
/// </summary>
public sealed class Generation
{
    /// <summary>Database-issued key of the AI call.</summary>
    public int Id { get; private set; }

    /// <summary>What the call was for (card, verify, route).</summary>
    public GenerationPurpose Purpose { get; set; }

    /// <summary>The model that answered, as the gateway reports it.</summary>
    public string Model { get; set; } = "";

    /// <summary>Version of the prompt text, so an answer can be traced to the wording that produced it.</summary>
    public string? PromptVersion { get; set; }

    /// <summary>The knowledge the call was about; null for a route, which answers a question.</summary>
    public int? KnowledgeId { get; set; }

    /// <summary>Navigation to <see cref="KnowledgeId"/>.</summary>
    public Knowledge? Knowledge { get; set; }

    /// <summary>
    /// When the call started; set by the database unless left unset. The row of a check attempt sets it itself from the clock of the
    /// service, so that the count of attempts per day and the border of the day use one clock (plan B003, "Данные").
    /// </summary>
    public DateTimeOffset StartedAt { get; set; }

    /// <summary>How long the call took, in milliseconds.</summary>
    public int? DurationMs { get; set; }

    /// <summary>What the model returned, kept as received (section 60: the answer is recorded even if the client left).</summary>
    public string? RawOutput { get; set; }
}
