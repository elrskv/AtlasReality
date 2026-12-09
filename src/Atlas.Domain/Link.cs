using Atlas.Service.Domain.Codes;

namespace Atlas.Service.Domain;

/// <summary>Link between two knowledge rows that the AI chose or added. Article links nobody chose live in draft.candidate. Table <c>atlas.link</c>.</summary>
public sealed class Link
{
    public int Id { get; private set; }

    public int FromId { get; set; }

    public Knowledge? From { get; set; }

    public int ToId { get; set; }

    public Knowledge? To { get; set; }

    public int KindId { get; set; }

    public LinkKind? Kind { get; set; }

    public LinkOrigin Origin { get; set; }

    public int GenerationId { get; set; }

    public Generation? Generation { get; set; }

    public DateTimeOffset CreatedAt { get; private set; }

    public DateTimeOffset? RetiredAt { get; set; }
}
