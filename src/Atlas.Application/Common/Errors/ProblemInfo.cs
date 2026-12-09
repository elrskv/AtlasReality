namespace Atlas.Application.Common.Errors;

/// <summary>How a <see cref="ProblemCode"/> goes out: the HTTP status, the <c>title</c> and the <c>type</c> of ProblemDetails.</summary>
public readonly record struct ProblemInfo(int Status, string Title, string Type);
