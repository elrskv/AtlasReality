namespace Atlas.Application.Common.Errors;

/// <summary>
/// An expected failure of a use case (backend standard, section 6, ADR 0008, ADR 0009). Thrown by whoever knows the cause - a handler
/// or the AI gateway; <c>ProblemTable</c> in Atlas.Api says how it goes out. It carries a <see cref="Message"/> (a key and its
/// values), not a text: the language is chosen where the answer is written.
/// </summary>
public abstract class AtlasException(ProblemCode code, Message detail, Exception? inner = null) : Exception(detail.ToString(), inner)
{
    /// <summary>Which failure it is; <c>ProblemTable</c> in Atlas.Api turns it into status, title and type.</summary>
    public ProblemCode Code { get; } = code;

    /// <summary>The <c>detail</c> as a key and values; <see cref="Exception.Message"/> is the same in English, for the log.</summary>
    public Message Detail { get; } = detail;
}
