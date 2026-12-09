using Atlas.Domain.Reconciling;

namespace Atlas.Infrastructure.Readers;

/// <summary>A match as the batch query reads it: the cleaned name it was found for, then the match itself.</summary>
/// <param name="Name">The cleaned name the match was found for.</param>
/// <param name="KnowledgeId">The knowledge that has the name.</param>
/// <param name="RecordKind">Kind of its article; 0 without an article.</param>
/// <param name="IsTitle">The name is the title of the knowledge.</param>
/// <param name="AliasOnly">The name is only a Wikidata alias of it.</param>
/// <param name="TextBytes">Length of its article.</param>
internal sealed record NamedMatch(string Name, int KnowledgeId, short RecordKind, bool IsTitle, bool AliasOnly, int TextBytes)
{
    /// <summary>The match without the name it was found for, as the rule reads it.</summary>
    public NameMatch Match => new(KnowledgeId, RecordKind, IsTitle, AliasOnly, TextBytes);
}
