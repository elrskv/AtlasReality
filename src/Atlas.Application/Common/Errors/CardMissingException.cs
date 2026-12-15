namespace Atlas.Application.Common.Errors;

/// <summary>The knowledge has no card yet (404).</summary>
public sealed class CardMissingException()
    : AtlasException(ProblemCode.CardMissing, MessageKey.CardMissing.With());
