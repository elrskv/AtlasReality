namespace Atlas.Application.Common.Errors;

/// <summary>There is no such question or knowledge (404).</summary>
public sealed class NotFoundException(Message detail) : AtlasException(ProblemCode.NotFound, detail);
