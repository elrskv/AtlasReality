namespace Atlas.Domain.Codes;

/// <summary>How the kind of a knowledge was obtained. Stored as text in snake_case: <c>wikidata</c>, <c>rule</c>, <c>ai</c>.</summary>
public enum KindSource
{
    /// <summary>Taken from the Wikidata classes of the article (section 49).</summary>
    Wikidata,
    /// <summary>Given by the rule for concepts (section 51).</summary>
    Rule,
    /// <summary>Named by the AI on the first visit, where Wikidata is silent.</summary>
    Ai,
}
