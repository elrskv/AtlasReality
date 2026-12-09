namespace Atlas.Domain.Codes;

/// <summary>
/// Kind of knowledge (section 51; fictional is the tenth kind, migration 0002). Stored as text in snake_case: <c>person</c>, <c>place</c>,
/// <c>work</c>, <c>organization</c>, <c>event</c>, <c>natural_object</c>, <c>artifact</c>, <c>concept</c>, <c>overview</c>,
/// <c>fictional</c>.
/// </summary>
public enum KnowledgeKind
{
    /// <summary>A human being.</summary>
    Person,
    /// <summary>A place on Earth or beyond it.</summary>
    Place,
    /// <summary>A work: book, film, song, painting.</summary>
    Work,
    /// <summary>An organisation, company or state body.</summary>
    Organization,
    /// <summary>An event with a time.</summary>
    Event,
    /// <summary>A natural thing: water, a cat, a star.</summary>
    NaturalObject,
    /// <summary>A made thing: a tool, a machine.</summary>
    Artifact,
    /// <summary>A concept, theory or phenomenon; what is left once the other kinds are named (section 51).</summary>
    Concept,
    /// <summary>An overview article: a list or a page that gathers others.</summary>
    Overview,
    /// <summary>A fictional being, place or thing (tenth kind, migration 0002).</summary>
    Fictional,
}
