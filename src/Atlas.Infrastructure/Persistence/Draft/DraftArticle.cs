namespace Atlas.Infrastructure.Persistence.Draft;

/// <summary>Wikipedia article: what the dump says about a knowledge. Table <c>draft.article</c>, read only.</summary>
public sealed class DraftArticle
{
    /// <summary>The knowledge number.</summary>
    public int KnowledgeId { get; init; }

    /// <summary>Id of the article in Russian Wikipedia.</summary>
    public int WikiPageId { get; init; }

    /// <summary>Title of the article.</summary>
    public string Title { get; init; } = "";

    /// <summary>0 knowledge, 1 disambiguation page, 2 list, 3 year or date, 4 short stub.</summary>
    public short RecordKind { get; init; }

    /// <summary>Length of the article text; the tie-break of the reconciliation rule.</summary>
    public int TextBytes { get; init; }

    /// <summary>The start of the article; null when it has none.</summary>
    public string? Lead { get; init; }
}
