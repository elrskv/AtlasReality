using Atlas.Application.Common.Errors;

namespace Atlas.Api.Platform.Errors;

/// <summary>
/// How an error goes out: the HTTP status, the <c>type</c> of ProblemDetails and the key of its <c>title</c>. It holds no text: the
/// writer takes the title from the resources (ADR 0009).
/// </summary>
/// <param name="Status">HTTP status code.</param>
/// <param name="Type">Stable kebab-case type; clients tell failures apart by it.</param>
/// <param name="TitleKey">The key of the <c>title</c> in the resources.</param>
internal readonly record struct ProblemInfo(int Status, string Type, MessageKey0 TitleKey);
