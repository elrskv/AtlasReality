namespace Atlas.Domain.Codes;

/// <summary>
/// What a name the AI wrote resolved to. Stored as text in snake_case: <c>found</c>, <c>synonym</c>, <c>ambiguous</c>, <c>created</c>.
/// </summary>
public enum ReconciliationOutcome
{
    /// <summary>The name is the title of one knowledge.</summary>
    Found,
    /// <summary>The name belongs to one knowledge as another name (redirect or Wikidata alias).</summary>
    Synonym,
    /// <summary>Several knowledge rows have the name; one was chosen by the rule.</summary>
    Ambiguous,
    /// <summary>The base had nothing, so a new knowledge was created.</summary>
    Created,
}
