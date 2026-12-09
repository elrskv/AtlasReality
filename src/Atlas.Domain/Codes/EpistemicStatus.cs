namespace Atlas.Domain.Codes;

/// <summary>
/// How firmly a claim is known. Stored as text in snake_case: <c>established</c>, <c>theory</c>, <c>hypothesis</c>, <c>interpretation</c>.
/// </summary>
public enum EpistemicStatus
{
    /// <summary>Accepted as fact by the field.</summary>
    Established,
    /// <summary>A developed explanation that is still a theory.</summary>
    Theory,
    /// <summary>A proposal that is not established.</summary>
    Hypothesis,
    /// <summary>A reading of facts that people dispute.</summary>
    Interpretation,
}
