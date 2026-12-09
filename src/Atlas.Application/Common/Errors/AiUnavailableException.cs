namespace Atlas.Application.Common.Errors;

/// <summary>The AI cannot be reached: no command, it failed, or nothing is recorded (502).</summary>
public sealed class AiUnavailableException(string detail) : AtlasException(ProblemCode.AiUnavailable, detail);
