namespace Atlas.Application.Common.Errors;

/// <summary>The AI answered in a form that cannot be read (502).</summary>
public sealed class AiBadAnswerException(string detail) : AtlasException(ProblemCode.AiBadAnswer, detail);
