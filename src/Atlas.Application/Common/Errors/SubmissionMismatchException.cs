namespace Atlas.Application.Common.Errors;

/// <summary>The submission number is already taken by another question (422). Raised from step Ш7 of the plan.</summary>
public sealed class SubmissionMismatchException()
    : AtlasException(ProblemCode.SubmissionMismatch, MessageKey.SubmissionMismatch.With());
