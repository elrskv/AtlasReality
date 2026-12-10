namespace Atlas.Application.Common.Errors;

/// <summary>The AI answered in a form that cannot be read (502).</summary>
public sealed class AiBadAnswerException(Message detail, Exception? inner = null)
    : AtlasException(ProblemCode.AiBadAnswer, detail, inner);
