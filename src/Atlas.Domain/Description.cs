using Atlas.Domain.Codes;

namespace Atlas.Domain;

/// <summary>
/// Description of a knowledge written by the AI. Old versions are kept: one is current, the rest stay. Table <c>atlas.description</c>.
/// </summary>
public sealed class Description
{
    /// <summary>Database-issued key of the description.</summary>
    public int Id { get; private set; }

    /// <summary>The knowledge the text describes.</summary>
    public int KnowledgeId { get; set; }

    /// <summary>Navigation to <see cref="KnowledgeId"/>.</summary>
    public Knowledge? Knowledge { get; set; }

    /// <summary>The AI call that wrote the text.</summary>
    public int GenerationId { get; set; }

    /// <summary>Navigation to <see cref="GenerationId"/>.</summary>
    public Generation? Generation { get; set; }

    /// <summary>The card text, in Russian.</summary>
    public string Body { get; set; } = "";

    /// <summary>Step of the verification ladder the text has reached.</summary>
    public Verification Verification { get; set; }

    /// <summary>True for the one version that the card shows; older versions stay with false.</summary>
    public bool IsCurrent { get; set; }

    /// <summary>Set by the database on insert.</summary>
    public DateTimeOffset CreatedAt { get; private set; }
}
