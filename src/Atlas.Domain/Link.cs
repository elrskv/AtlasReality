using Atlas.Domain.Codes;

namespace Atlas.Domain;

/// <summary>
/// Link between two knowledge rows that the AI chose or added. Article links nobody chose live in draft.candidate. Table <c>atlas.link</c>.
/// </summary>
public sealed class Link
{
    /// <summary>Database-issued key of the link.</summary>
    public int Id { get; private set; }

    /// <summary>The knowledge the link starts from.</summary>
    public int FromId { get; set; }

    /// <summary>Navigation to <see cref="FromId"/>.</summary>
    public Knowledge? From { get; set; }

    /// <summary>The knowledge the link leads to.</summary>
    public int ToId { get; set; }

    /// <summary>Navigation to <see cref="ToId"/>.</summary>
    public Knowledge? To { get; set; }

    /// <summary>The link kind (second layer) that words the link.</summary>
    public int KindId { get; set; }

    /// <summary>Navigation to <see cref="KindId"/>.</summary>
    public LinkKind? Kind { get; set; }

    /// <summary>Whether the article has the link the AI chose, only the AI has it, or both.</summary>
    public LinkOrigin Origin { get; set; }

    /// <summary>The AI call that chose the link.</summary>
    public int GenerationId { get; set; }

    /// <summary>Navigation to <see cref="GenerationId"/>.</summary>
    public Generation? Generation { get; set; }

    /// <summary>Set by the database on insert.</summary>
    public DateTimeOffset CreatedAt { get; private set; }

    /// <summary>When the link was withdrawn; null while it stands.</summary>
    public DateTimeOffset? RetiredAt { get; set; }
}
