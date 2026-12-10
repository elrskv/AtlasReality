using Atlas.Application.Features.Questions.Submissions;

namespace Atlas.Application.Features.Questions.AskQuestion;

/// <summary>Scenarios 1 and 2: the author asks; the answer, the route and three next questions come back and are written.</summary>
/// <param name="Question">The question as typed; the validator checks its length against the setting, the handler cleans it.</param>
/// <param name="SubmissionId">The number of the submission from <c>Idempotency-Key</c>; null when the request had none.</param>
public sealed record Command(string Question, Guid? SubmissionId = null) : ISubmittedCommand
{
    /// <inheritdoc />
    public SubmissionForm Form => SubmissionForm.Own(Question);
}
