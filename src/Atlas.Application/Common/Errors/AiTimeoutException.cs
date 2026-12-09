namespace Atlas.Application.Common.Errors;

/// <summary>The AI did not answer in time (504).</summary>
public sealed class AiTimeoutException(string detail) : AtlasException(ProblemCode.AiTimeout, detail);
