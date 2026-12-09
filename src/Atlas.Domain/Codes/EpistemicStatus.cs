namespace Atlas.Service.Domain.Codes;

/// <summary>How firmly a claim is known. Stored as text in snake_case: <c>established</c>, <c>theory</c>, <c>hypothesis</c>, <c>interpretation</c>.</summary>
public enum EpistemicStatus
{
    Established,
    Theory,
    Hypothesis,
    Interpretation,
}
