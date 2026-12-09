namespace Atlas.Service.Domain.Codes;

/// <summary>Kind of knowledge (section 51; fictional is the tenth kind, migration 0002). Stored as text in snake_case: <c>person</c>, <c>place</c>, <c>work</c>, <c>organization</c>, <c>event</c>, <c>natural_object</c>, <c>artifact</c>, <c>concept</c>, <c>overview</c>, <c>fictional</c>.</summary>
public enum KnowledgeKind
{
    Person,
    Place,
    Work,
    Organization,
    Event,
    NaturalObject,
    Artifact,
    Concept,
    Overview,
    Fictional,
}
