namespace Atlas.Application.Common.Errors;

/// <summary>This instance does not check cards, or the request is a trial one (409).</summary>
public sealed class VerificationOffException()
    : AtlasException(ProblemCode.VerificationOff, MessageKey.VerificationOff.With());
