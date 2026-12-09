namespace Atlas.Application.Common.Errors;

/// <summary>An expected failure returned as a value, not thrown (backend standard, section 6). Detail is text for a person, in Russian.</summary>
public sealed record Failure(ProblemCode Code, string Detail);
