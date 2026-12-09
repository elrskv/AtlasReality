namespace Atlas.Infrastructure.Persistence.Draft;

/// <summary>Wikipedia article: what the dump says about a knowledge. Table <c>draft.article</c>, read only.</summary>
public sealed class DraftArticle
{
    public int KnowledgeId { get; init; }

    public int WikiPageId { get; init; }

    public string Title { get; init; } = "";

    public short RecordKind { get; init; }

    public int TextBytes { get; init; }

    public string? Lead { get; init; }
}
