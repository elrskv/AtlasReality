namespace Atlas.Domain.Reconciling;

/// <summary>A knowledge that has the name, after merged knowledge was replaced by the one it went into.</summary>
/// <param name="KnowledgeId">The knowledge that has the name.</param>
/// <param name="RecordKind">
/// Of its article: 0 knowledge, 1 disambiguation page, 2 list, 3 year or date, 4 short stub; 0 when there is no article.
/// </param>
/// <param name="IsTitle">The name is the knowledge's title.</param>
/// <param name="AliasOnly">The knowledge has the name only as a Wikidata alias (<c>draft.name.source = 3</c>).</param>
/// <param name="TextBytes">Length of its article; the tie-break of rule point 5.</param>
public sealed record NameMatch(int KnowledgeId, short RecordKind, bool IsTitle, bool AliasOnly, int TextBytes);
