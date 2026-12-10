namespace Atlas.Application.Common.Errors;

/// <summary>The answer to this question is still being written; try again later (409). Raised from step Ш7 of the plan.</summary>
public sealed class QuestionInProgressException()
    : AtlasException(ProblemCode.QuestionInProgress, MessageKey.QuestionInProgress.With());
