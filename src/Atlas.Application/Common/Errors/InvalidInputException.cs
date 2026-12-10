namespace Atlas.Application.Common.Errors;

/// <summary>The input is wrong in a way the attribute check cannot see (400).</summary>
public sealed class InvalidInputException(Message detail) : AtlasException(ProblemCode.InvalidInput, detail);
