namespace Atlas.Application.Common.Errors;

/// <summary>The daily cap of checks is spent; ask again tomorrow (409).</summary>
public sealed class VerificationCapException()
    : AtlasException(ProblemCode.VerificationCap, MessageKey.VerificationCap.With());
