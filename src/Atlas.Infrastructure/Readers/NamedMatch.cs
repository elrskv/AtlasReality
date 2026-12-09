using Atlas.Domain.Reconciling;

namespace Atlas.Infrastructure.Readers;

/// <summary>A match as the batch query reads it: the cleaned name it was found for, then the match itself.</summary>
internal sealed record NamedMatch(string Name, int KnowledgeId, short RecordKind, bool IsTitle, bool AliasOnly, int TextBytes)
{
    public NameMatch Match => new(KnowledgeId, RecordKind, IsTitle, AliasOnly, TextBytes);
}
