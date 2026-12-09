namespace Atlas.Service.Domain.Codes;

/// <summary>How the kind of a knowledge was obtained. Stored as text in snake_case: <c>wikidata</c>, <c>rule</c>, <c>ai</c>.</summary>
public enum KindSource
{
    Wikidata,
    Rule,
    Ai,
}
