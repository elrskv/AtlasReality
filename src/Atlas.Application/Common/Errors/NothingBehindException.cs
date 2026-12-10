namespace Atlas.Application.Common.Errors;

/// <summary>A step back along an empty trail (409).</summary>
public sealed class NothingBehindException() : AtlasException(ProblemCode.NothingBehind, MessageKey.NothingBehind.With());
