namespace Atlas.Application.Common.Errors;

/// <summary>How a <see cref="ProblemCode"/> goes out: the HTTP status, the <c>title</c> and the <c>type</c> of ProblemDetails.</summary>
/// <param name="Status">HTTP status code.</param>
/// <param name="Title">Short English title.</param>
/// <param name="Type">Stable kebab-case type; clients tell failures apart by it.</param>
public readonly record struct ProblemInfo(int Status, string Title, string Type);
