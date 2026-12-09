namespace Atlas.Application.Common.Errors;

/// <summary>
/// An expected failure of a use case (backend standard, section 6, ADR 0008). Thrown by whoever knows the cause - a handler or
/// the AI gateway; <c>ProblemTable</c> in Atlas.Api says how it goes out. The message is text for a person, in Russian.
/// </summary>
public abstract class AtlasException(ProblemCode code, string detail) : Exception(detail)
{
    /// <summary>Which failure it is; <c>ProblemTable</c> in Atlas.Api turns it into status, title and type.</summary>
    public ProblemCode Code { get; } = code;
}
